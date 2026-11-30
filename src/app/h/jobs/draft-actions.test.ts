import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { memoryStores } from "@/lib/stores/memory";
import type { Stores } from "@/lib/stores/types";

const h = vi.hoisted(() => ({
  stores: null as unknown as Stores,
  user: null as { id: string; email: string } | null,
  rpc: vi.fn(),
  draft: vi.fn(),
  usageClientCalls: 0,
}));
vi.mock("@/lib/hosted/auth", () => ({
  requireUser: async () => {
    if (!h.user) throw new Error("REDIRECT /sign-in");
    return h.user;
  },
  supabaseServer: async () => ({}),
}));
vi.mock("@/lib/stores/supabase", () => ({ supabaseStores: () => h.stores }));
vi.mock("@/lib/hosted/usage-client", () => ({
  usageClient: () => {
    h.usageClientCalls++;
    return { rpc: h.rpc };
  },
}));
vi.mock("@/lib/ai/draft-follow-up", async () => {
  const real = await vi.importActual<typeof import("@/lib/ai/draft-follow-up")>("@/lib/ai/draft-follow-up");
  return { ...real, draftFollowUp: h.draft };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));

import { AI_OFF_MESSAGE } from "@/lib/hosted/chat-copy";
import { DRAFT_SYSTEM, followUpRequestText, MAX_DRAFT_OUTPUT_TOKENS, TONE_INSTRUCTIONS } from "@/lib/ai/draft-follow-up";
import { estimateCents } from "@/lib/hosted/cap";
import { UNKNOWN_TONE_MESSAGE } from "@/lib/hosted/draft-tone";
import { MAX_DRAFT_CHARS } from "@/lib/stores/types";
import { approveDraft, editDraft, requestDraft } from "./draft-actions";

const form = (entries: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
};
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

/** A job whose follow-up date has passed: due. */
async function dueJob(userId = "user-1"): Promise<number> {
  const rec = await h.stores.pipeline.add(userId, { title: "UX", company: "Acme", employerDomain: "", postingUrl: "", source: "manual", stage: "applied", appliedOn: daysAgo(14), nextFollowUp: daysAgo(4), contactName: "Sam Rivera" });
  return rec.id;
}
/** A job with no follow-up date at the saved stage: neither due nor stale. */
async function quietJob(userId = "user-1"): Promise<number> {
  const rec = await h.stores.pipeline.add(userId, { title: "Quiet", company: "Beta", employerDomain: "", postingUrl: "https://beta.test/1", source: "manual", stage: "saved" });
  return rec.id;
}

beforeEach(() => {
  h.stores = memoryStores();
  h.user = { id: "user-1", email: "friend@example.test" };
  h.rpc.mockReset();
  h.draft.mockReset();
  h.usageClientCalls = 0;
});
afterEach(() => vi.unstubAllEnvs());

describe("draft request with the cap at 0 (the default)", () => {
  it("refuses with the plain AI-off message, calls nothing and creates nothing", async () => {
    const id = await dueJob();
    const r = await requestDraft(null, form({ id: String(id) }));
    expect(r?.message).toBe(AI_OFF_MESSAGE);
    expect(h.draft).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.usageClientCalls).toBe(0);
    expect(await h.stores.drafts.list("user-1", id)).toEqual([]);
  });
});

describe("draft request with a budget", () => {
  beforeEach(() => {
    vi.stubEnv("AI_CAP_PER_USER_CENTS", "500");
    vi.stubEnv("AI_CEILING_CENTS", "5000");
    h.rpc.mockResolvedValue({ data: true, error: null });
  });

  it("requires a signed-in user first", async () => {
    h.user = null;
    await expect(requestDraft(null, form({ id: "1" }))).rejects.toThrow(/REDIRECT \/sign-in/);
    expect(h.usageClientCalls).toBe(0);
  });

  // Allowed move: create gives draft.
  it("for a due job: reserves for the session user, settles, and saves a new draft with status draft", async () => {
    const id = await dueJob();
    await h.stores.profile.save("user-1", { identity: { firstName: "Ada", lastName: "L", email: "ada@example.test", phone: "555", city: "X", linkedinUrl: "", portfolioUrl: "", headline: "Product designer" }, education: [], experience: [], skills: [], owner: {} });
    h.draft.mockResolvedValue({ ok: true, body: "Hi Sam, checking in.", actualCents: 1.2 });
    const r = await requestDraft(null, form({ id: String(id), user_id: "user-2" }));
    expect(r?.status).toBe("saved");
    expect(h.rpc.mock.calls[0][1]).toMatchObject({ p_user_id: "user-1", per_user_cap: 500, ceiling: 5000 });
    expect(h.rpc.mock.calls[1][1]).toMatchObject({ p_user_id: "user-1", actual: 2 });
    const arg = h.draft.mock.calls[0][0];
    expect(arg).toMatchObject({ senderFirstName: "Ada", senderHeadline: "Product designer", job: { title: "UX", company: "Acme", stage: "applied", contactName: "Sam Rivera" } });
    expect(JSON.stringify(arg)).not.toContain("ada@example.test");
    expect(arg.daysSince).toBe(14);
    const [d] = await h.stores.drafts.list("user-1", id);
    expect(d).toMatchObject({ pipelineId: id, body: "Hi Sam, checking in.", status: "draft" });
    expect(d.approvedAt).toBeUndefined();
    expect(await h.stores.drafts.list("user-2", id)).toEqual([]);
  });

  it("passes the user's own voice sample to the model, never another user's", async () => {
    const id = await dueJob();
    await h.stores.voice.save("user-1", "Hey, short and warm.");
    await h.stores.voice.save("user-2", "other-user-voice");
    h.draft.mockResolvedValue({ ok: true, body: "Hi Sam", actualCents: 1 });
    await requestDraft(null, form({ id: String(id), voiceSample: "from-the-form" }));
    const arg = h.draft.mock.calls[0][0];
    expect(arg.voice).toEqual({ sample: "Hey, short and warm.", examples: [] });
    expect(JSON.stringify(arg)).not.toContain("other-user-voice");
    expect(JSON.stringify(arg)).not.toContain("from-the-form");
  });

  it("with no sample the call carries an empty voice, and a long sample raises the reserved estimate", async () => {
    const id = await dueJob();
    h.draft.mockResolvedValue({ ok: true, body: "Hi Sam", actualCents: 1 });
    await requestDraft(null, form({ id: String(id) }));
    expect(h.draft.mock.calls[0][0].voice).toEqual({ examples: [] });
    const without = h.rpc.mock.calls[0][1].est_cents as number;

    h.rpc.mockClear();
    h.draft.mockClear();
    const id2 = await dueJob();
    await h.stores.voice.save("user-1", "<".repeat(3000));
    await requestDraft(null, form({ id: String(id2) }));
    expect(h.draft.mock.calls[0][0].voice.sample).toBe("<".repeat(3000));
    expect(h.rpc.mock.calls[0][1].est_cents as number).toBeGreaterThan(without);
  });

  it("passes the user's own approved texts as examples only when learning is on, and they raise the estimate", async () => {
    const id = await dueJob();
    const mine = await h.stores.drafts.create("user-1", id, "<".repeat(800));
    await h.stores.drafts.approve("user-1", mine.id);
    await h.stores.drafts.create("user-1", id, "my-unapproved-draft");
    const other = await dueJob("user-2");
    const theirs = await h.stores.drafts.create("user-2", other, "other-user-approved");
    await h.stores.drafts.approve("user-2", theirs.id);
    await h.stores.voice.setLearn("user-2", true);
    h.draft.mockResolvedValue({ ok: true, body: "Hi Sam", actualCents: 1 });

    await requestDraft(null, form({ id: String(id), learn: "on", examples: "from-the-form" }));
    expect(h.draft.mock.calls[0][0].voice).toEqual({ examples: [] });
    const off = h.rpc.mock.calls[0][1].est_cents as number;

    await h.stores.voice.setLearn("user-1", true);
    h.rpc.mockClear();
    h.draft.mockClear();
    await requestDraft(null, form({ id: String(id) }));
    const arg = h.draft.mock.calls[0][0];
    expect(arg.voice).toEqual({ examples: ["<".repeat(800)] });
    for (const leak of ["other-user-approved", "my-unapproved-draft", "from-the-form"]) expect(JSON.stringify(arg)).not.toContain(leak);
    expect(h.rpc.mock.calls[0][1].est_cents as number).toBeGreaterThan(off);
  });

  it("works for a stale job that has no follow-up date", async () => {
    // The memory store stamps updatedAt from its clock, so a clock 90 days back makes the job stale today.
    h.stores = memoryStores({ now: () => new Date(Date.now() - 90 * 86_400_000) });
    const old = await h.stores.pipeline.add("user-1", { title: "Old", company: "Gamma", employerDomain: "", postingUrl: "https://gamma.test/1", source: "manual", stage: "applied" });
    h.draft.mockResolvedValue({ ok: true, body: "Hello [contact name]", actualCents: 1 });
    const r = await requestDraft(null, form({ id: String(old.id) }));
    expect(r?.status).toBe("saved");
  });

  // Refused move: a job that is neither due nor stale.
  it("refuses a job that is neither due nor stale before anything is reserved", async () => {
    const id = await quietJob();
    const r = await requestDraft(null, form({ id: String(id) }));
    expect(r?.message).toMatch(/due for a follow-up or has been quiet/i);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.draft).not.toHaveBeenCalled();
    expect(await h.stores.drafts.list("user-1", id)).toEqual([]);
  });

  it("user B cannot request a draft for user A's job; nothing is reserved or asked", async () => {
    const id = await dueJob("user-1");
    h.user = { id: "user-2", email: "other@example.test" };
    await expect(requestDraft(null, form({ id: String(id) }))).rejects.toThrow(/REDIRECT \/h\/jobs$/);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.draft).not.toHaveBeenCalled();
  });

  it("rejects a bad id without calling anything", async () => {
    await expect(requestDraft(null, form({ id: "abc" }))).rejects.toThrow(/id/);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("does not ask the model or save when the reservation is refused", async () => {
    const id = await dueJob();
    h.rpc.mockResolvedValue({ data: false, error: null });
    const r = await requestDraft(null, form({ id: String(id) }));
    expect(r?.message).toMatch(/not available/);
    expect(h.draft).not.toHaveBeenCalled();
    expect(await h.stores.drafts.list("user-1", id)).toEqual([]);
  });

  it("saves nothing and settles at actual cost when the reply was billed but unusable", async () => {
    const id = await dueJob();
    h.draft.mockResolvedValue({ ok: false, message: "Claude returned no text.", actualCents: 2.4, billed: true });
    const r = await requestDraft(null, form({ id: String(id) }));
    expect(r?.message).toMatch(/no text/);
    expect(h.rpc.mock.calls[1][1]).toMatchObject({ actual: 3 });
    expect(await h.stores.drafts.list("user-1", id)).toEqual([]);
  });

  it("settles a billed failure with unknown usage at the reservation, never 0", async () => {
    const id = await dueJob();
    h.draft.mockResolvedValue({ ok: false, message: "Claude returned no text.", billed: true });
    await requestDraft(null, form({ id: String(id) }));
    const { reserved, actual } = h.rpc.mock.calls[1][1] as { reserved: number; actual: number };
    expect(actual).toBe(reserved);
    expect(actual).toBeGreaterThan(0);
  });

  it("settles 0 when no response arrived", async () => {
    const id = await dueJob();
    h.draft.mockResolvedValue({ ok: false, message: "Could not reach Anthropic. Try again shortly." });
    await requestDraft(null, form({ id: String(id) }));
    expect(h.rpc.mock.calls[1][1]).toMatchObject({ actual: 0 });
    expect(await h.stores.drafts.list("user-1", id)).toEqual([]);
  });
});

describe("draft tone", () => {
  beforeEach(() => {
    vi.stubEnv("AI_CAP_PER_USER_CENTS", "500");
    vi.stubEnv("AI_CEILING_CENTS", "5000");
    h.rpc.mockResolvedValue({ data: true, error: null });
    h.draft.mockResolvedValue({ ok: true, body: "Hi Sam", actualCents: 1 });
  });

  it("no tone field means friendly", async () => {
    const id = await dueJob();
    await requestDraft(null, form({ id: String(id) }));
    expect(h.draft.mock.calls[0][0].tone).toBe("friendly");
  });

  it("passes a known tone to the model module, and the reserve is sized from the same request text, tone line included", async () => {
    for (const tone of ["friendly", "firm", "final"] as const) {
      h.rpc.mockClear();
      h.draft.mockClear();
      const id = await dueJob();
      await requestDraft(null, form({ id: String(id), tone }));
      const arg = h.draft.mock.calls[0][0];
      expect(arg.tone).toBe(tone);
      const text = followUpRequestText(arg);
      expect(text).toContain(TONE_INSTRUCTIONS[tone]);
      expect(h.rpc.mock.calls[0][1].est_cents).toBe(estimateCents(DRAFT_SYSTEM.length + text.length, MAX_DRAFT_OUTPUT_TOKENS));
    }
  });

  it("an unknown tone is refused with a plain message before anything is reserved, asked or created", async () => {
    for (const bad of ["angry", "", "FIRM", "final notice: pay up"]) {
      const id = await dueJob();
      const r = await requestDraft(null, form({ id: String(id), tone: bad }));
      expect(r?.message).toBe(UNKNOWN_TONE_MESSAGE);
      expect(h.rpc).not.toHaveBeenCalled();
      expect(h.usageClientCalls).toBe(0);
      expect(h.draft).not.toHaveBeenCalled();
      expect(await h.stores.drafts.list("user-1", id)).toEqual([]);
    }
  });

  it("an unknown tone is refused even when the AI is off, without touching the cap", async () => {
    vi.unstubAllEnvs();
    const id = await dueJob();
    const r = await requestDraft(null, form({ id: String(id), tone: "threatening" }));
    expect(r?.message).toBe(UNKNOWN_TONE_MESSAGE);
    expect(h.usageClientCalls).toBe(0);
  });

  it("the tone is not saved on the draft", async () => {
    const id = await dueJob();
    await requestDraft(null, form({ id: String(id), tone: "firm" }));
    const [d] = await h.stores.drafts.list("user-1", id);
    expect(JSON.stringify(d)).not.toContain("firm");
  });
});

describe("approve and edit (no model, no cap)", () => {
  async function seeded(body = "Hi Sam.") {
    const id = await dueJob();
    const d = await h.stores.drafts.create("user-1", id, body);
    return { id, d };
  }

  // Allowed move: draft to approved with a non-empty body.
  it("approve moves draft to approved, stamps approvedAt, and touches neither the cap nor the model", async () => {
    const { id, d } = await seeded();
    const r = await approveDraft(null, form({ draftId: d.id, id: String(id) }));
    expect(r?.status).toBe("approved");
    const [after] = await h.stores.drafts.list("user-1", id);
    expect(after.status).toBe("approved");
    expect(after.approvedAt).toBeTruthy();
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.usageClientCalls).toBe(0);
    expect(h.draft).not.toHaveBeenCalled();
  });

  // Refused move: approve an empty body.
  it("approve on an empty body is refused naming the field, and the draft stays draft", async () => {
    const { id, d } = await seeded();
    await h.stores.drafts.edit("user-1", d.id, "   ");
    const r = await approveDraft(null, form({ draftId: d.id, id: String(id) }));
    expect(r?.message).toMatch(/body/);
    expect((await h.stores.drafts.list("user-1", id))[0].status).toBe("draft");
  });

  it("approving an approved draft is idempotent: same approvedAt, no cap use", async () => {
    const { id, d } = await seeded();
    await approveDraft(null, form({ draftId: d.id, id: String(id) }));
    const first = (await h.stores.drafts.list("user-1", id))[0];
    await approveDraft(null, form({ draftId: d.id, id: String(id) }));
    const second = (await h.stores.drafts.list("user-1", id))[0];
    expect(second).toEqual(first);
    expect(h.usageClientCalls).toBe(0);
  });

  // Allowed move: approved to draft by editing.
  it("edit after approve returns status draft with approvedAt cleared", async () => {
    const { id, d } = await seeded();
    await approveDraft(null, form({ draftId: d.id, id: String(id) }));
    const r = await editDraft(null, form({ draftId: d.id, id: String(id), body: "Changed wording." }));
    expect(r?.status).toBe("saved");
    const [after] = await h.stores.drafts.list("user-1", id);
    expect(after).toMatchObject({ body: "Changed wording.", status: "draft" });
    expect(after.approvedAt).toBeUndefined();
    expect(h.usageClientCalls).toBe(0);
  });

  it("edit over the length cap throws naming the field only", async () => {
    const { id, d } = await seeded();
    const err = await editDraft(null, form({ draftId: d.id, id: String(id), body: "secret-".repeat(Math.ceil((MAX_DRAFT_CHARS + 1) / 7)) })).catch((e: Error) => e);
    expect((err as Error).message).toMatch(/body/);
    expect((err as Error).message).not.toContain("secret-");
  });

  // Refused moves: another user's draft.
  it("user B cannot edit or approve user A's draft; A's draft is untouched", async () => {
    const { id, d } = await seeded();
    h.user = { id: "user-2", email: "other@example.test" };
    const e = await editDraft(null, form({ draftId: d.id, id: String(id), body: "hijack" }));
    expect(e?.message).toMatch(/not found/i);
    const a = await approveDraft(null, form({ draftId: d.id, id: String(id) }));
    expect(a?.message).toMatch(/not found/i);
    expect((await h.stores.drafts.list("user-1", id))[0]).toMatchObject({ body: "Hi Sam.", status: "draft" });
  });

  it("requires a signed-in user and a valid draft id", async () => {
    h.user = null;
    await expect(approveDraft(null, form({ draftId: "x", id: "1" }))).rejects.toThrow(/REDIRECT \/sign-in/);
    h.user = { id: "user-1", email: "friend@example.test" };
    await expect(approveDraft(null, form({ draftId: "not-a-uuid", id: "1" }))).rejects.toThrow(/draftId/);
  });
});

describe("the app never sends", () => {
  it("the action module imports no email, messaging or fetch client", () => {
    const src = readFileSync(new URL("./draft-actions.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/nodemailer|sendgrid|resend|twilio|smtp|gmail|\bfetch\(|axios/i);
  });
});
