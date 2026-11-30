import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { memoryStores } from "@/lib/stores/memory";
import type { Stores } from "@/lib/stores/types";

const h = vi.hoisted(() => ({
  stores: null as unknown as Stores,
  user: null as { id: string; email: string } | null,
  rpc: vi.fn(),
  letter: vi.fn(),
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
vi.mock("@/lib/ai/draft-cover-letter", async () => {
  const real = await vi.importActual<typeof import("@/lib/ai/draft-cover-letter")>("@/lib/ai/draft-cover-letter");
  return { ...real, draftCoverLetter: h.letter };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));

import { AI_OFF_MESSAGE } from "@/lib/hosted/chat-copy";
import { MAX_COVER_LETTER_CHARS } from "@/lib/stores/types";
import { approveCoverLetter, editCoverLetter, requestCoverLetter } from "./cover-letter-actions";

const form = (entries: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
};

let jobCount = 0;
async function ownJob(userId = "user-1", description = "Design tools for nurses."): Promise<number> {
  // The dedupe key is company + title, so the first job is titled "UX" and later ones get a numbered company.
  const n = jobCount++;
  const rec = await h.stores.pipeline.add(userId, { title: "UX", company: n === 0 ? "Acme" : `Acme ${n}`, employerDomain: "", postingUrl: "https://acme.test/jobs/1", source: "manual", stage: "saved", description, notes: "private-note", contactName: "Sam Rivera" });
  return rec.id;
}
async function saveProfile(userId = "user-1") {
  await h.stores.profile.save(userId, {
    identity: { firstName: "Ada", lastName: "Lovelace-secret", email: "ada@example.test", phone: "555-0100", city: "Queens-secret", linkedinUrl: "", portfolioUrl: "", headline: "Product designer" },
    education: [{ school: "Secret U", degree: "BA" }],
    experience: [{ employer: "Clinic Co", title: "UX Designer", start: "2021", end: "2024", location: "Secret City" }],
    skills: ["Figma"],
    owner: {},
  });
}

beforeEach(() => {
  h.stores = memoryStores();
  jobCount = 0;
  h.user = { id: "user-1", email: "friend@example.test" };
  h.rpc.mockReset();
  h.letter.mockReset();
  h.usageClientCalls = 0;
});
afterEach(() => vi.unstubAllEnvs());

describe("cover letter request with the cap at 0 (the default)", () => {
  it("refuses with the plain AI-off message, calls nothing and creates nothing", async () => {
    const id = await ownJob();
    const r = await requestCoverLetter(null, form({ id: String(id) }));
    expect(r?.message).toBe(AI_OFF_MESSAGE);
    expect(h.letter).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.usageClientCalls).toBe(0);
    expect(await h.stores.coverLetters.list("user-1", id)).toEqual([]);
  });
});

describe("cover letter request with a budget", () => {
  beforeEach(async () => {
    vi.stubEnv("AI_CAP_PER_USER_CENTS", "500");
    vi.stubEnv("AI_CEILING_CENTS", "5000");
    h.rpc.mockResolvedValue({ data: true, error: null });
    // The eligibility gate needs at least one past role or skill on the profile.
    await saveProfile();
  });

  it("requires a signed-in user first", async () => {
    h.user = null;
    await expect(requestCoverLetter(null, form({ id: "1" }))).rejects.toThrow(/REDIRECT \/sign-in/);
    expect(h.usageClientCalls).toBe(0);
  });

  it("refuses a job with blank posting text before reserving anything, and creates nothing", async () => {
    const id = await ownJob("user-1", "   ");
    const r = await requestCoverLetter(null, form({ id: String(id) }));
    expect(r?.message).toBe("Add the posting text to this job first.");
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.usageClientCalls).toBe(0);
    expect(h.letter).not.toHaveBeenCalled();
    expect(await h.stores.coverLetters.list("user-1", id)).toEqual([]);
  });

  it("refuses when the profile has no past roles and no skills before reserving anything, and creates nothing", async () => {
    const id = await ownJob();
    const p = (await h.stores.profile.get("user-1"))!;
    await h.stores.profile.save("user-1", { ...p, experience: [], skills: [] });
    const r = await requestCoverLetter(null, form({ id: String(id) }));
    expect(r?.message).toBe("Add at least one past role or skill to your profile first.");
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.usageClientCalls).toBe(0);
    expect(h.letter).not.toHaveBeenCalled();
    expect(await h.stores.coverLetters.list("user-1", id)).toEqual([]);
  });

  it("refuses a user with no saved profile at all, naming both things to add", async () => {
    // Fresh stores: no profile saved for this user.
    h.stores = memoryStores();
    const id = await ownJob("user-1", "");
    const r = await requestCoverLetter(null, form({ id: String(id) }));
    expect(r?.message).toBe("Add the posting text and at least one past role or skill to your profile first.");
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("reserves for the session user, settles, and saves a new letter with status draft from only the listed fields", async () => {
    const id = await ownJob();
    await saveProfile();
    h.letter.mockResolvedValue({ ok: true, body: "Dear hiring team,", actualCents: 1.2 });
    const r = await requestCoverLetter(null, form({ id: String(id), user_id: "user-2" }));
    expect(r?.status).toBe("saved");
    expect(h.rpc.mock.calls[0][1]).toMatchObject({ p_user_id: "user-1", per_user_cap: 500, ceiling: 5000 });
    expect(h.rpc.mock.calls[1][1]).toMatchObject({ p_user_id: "user-1", actual: 2 });
    const arg = h.letter.mock.calls[0][0];
    expect(arg).toEqual({
      job: { title: "UX", company: "Acme", description: "Design tools for nurses.", stage: "saved" },
      profile: { firstName: "Ada", headline: "Product designer", experience: [{ employer: "Clinic Co", title: "UX Designer", start: "2021", end: "2024" }], skills: ["Figma"] },
      voice: { examples: [] },
    });
    for (const secret of ["ada@example.test", "555-0100", "Lovelace-secret", "Queens-secret", "Secret U", "Secret City", "private-note", "Sam Rivera"]) {
      expect(JSON.stringify(arg)).not.toContain(secret);
    }
    const [d] = await h.stores.coverLetters.list("user-1", id);
    expect(d).toMatchObject({ pipelineId: id, body: "Dear hiring team,", status: "draft" });
    expect(d.approvedAt).toBeUndefined();
    expect(await h.stores.drafts.list("user-1", id)).toEqual([]);
  });

  it("passes the user's own voice sample, never another user's or one from the form", async () => {
    const id = await ownJob();
    await h.stores.voice.save("user-1", "Warm and plain.");
    await h.stores.voice.save("user-2", "other-user-voice");
    h.letter.mockResolvedValue({ ok: true, body: "Dear team", actualCents: 1 });
    await requestCoverLetter(null, form({ id: String(id), voiceSample: "from-the-form" }));
    const arg = h.letter.mock.calls[0][0];
    expect(arg.voice).toEqual({ sample: "Warm and plain.", examples: [] });
    expect(JSON.stringify(arg)).not.toContain("other-user-voice");
    expect(JSON.stringify(arg)).not.toContain("from-the-form");
  });

  it("passes the user's own approved letters as examples only when learning is on, and they raise the estimate", async () => {
    const id = await ownJob();
    const mine = await h.stores.coverLetters.create("user-1", id, "<".repeat(800));
    await h.stores.coverLetters.approve("user-1", mine.id);
    await h.stores.coverLetters.create("user-1", id, "my-unapproved-letter");
    const other = await ownJob("user-2");
    const theirs = await h.stores.coverLetters.create("user-2", other, "other-user-approved");
    await h.stores.coverLetters.approve("user-2", theirs.id);
    await h.stores.voice.setLearn("user-2", true);
    h.letter.mockResolvedValue({ ok: true, body: "Dear team", actualCents: 1 });

    await requestCoverLetter(null, form({ id: String(id), learn: "on" }));
    expect(h.letter.mock.calls[0][0].voice).toEqual({ examples: [] });
    const off = h.rpc.mock.calls[0][1].est_cents as number;

    await h.stores.voice.setLearn("user-1", true);
    h.rpc.mockClear();
    h.letter.mockClear();
    await requestCoverLetter(null, form({ id: String(id) }));
    const arg = h.letter.mock.calls[0][0];
    expect(arg.voice).toEqual({ examples: ["<".repeat(800)] });
    for (const leak of ["other-user-approved", "my-unapproved-letter"]) expect(JSON.stringify(arg)).not.toContain(leak);
    expect(h.rpc.mock.calls[0][1].est_cents as number).toBeGreaterThan(off);
  });

  it("sizes the reservation from the actual input: a long posting reserves more than a short one", async () => {
    h.letter.mockResolvedValue({ ok: true, body: "Dear team", actualCents: 1 });
    await requestCoverLetter(null, form({ id: String(await ownJob("user-1", "short")) }));
    const small = h.rpc.mock.calls[0][1].est_cents as number;
    h.rpc.mockClear();
    await requestCoverLetter(null, form({ id: String(await ownJob("user-1", "<".repeat(20_000))) }));
    expect(h.rpc.mock.calls[0][1].est_cents as number).toBeGreaterThan(small);
  });

  it("user B cannot request a letter for user A's job; nothing is reserved or asked", async () => {
    const id = await ownJob("user-1");
    h.user = { id: "user-2", email: "other@example.test" };
    await expect(requestCoverLetter(null, form({ id: String(id) }))).rejects.toThrow(/REDIRECT \/h\/jobs$/);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.letter).not.toHaveBeenCalled();
    expect(await h.stores.coverLetters.list("user-1", id)).toEqual([]);
  });

  it("rejects a bad id without calling anything", async () => {
    await expect(requestCoverLetter(null, form({ id: "abc" }))).rejects.toThrow(/id/);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("does not ask the model or save when the reservation is refused", async () => {
    const id = await ownJob();
    h.rpc.mockResolvedValue({ data: false, error: null });
    const r = await requestCoverLetter(null, form({ id: String(id) }));
    expect(r?.message).toMatch(/not available/);
    expect(h.letter).not.toHaveBeenCalled();
    expect(await h.stores.coverLetters.list("user-1", id)).toEqual([]);
  });

  it("saves nothing and settles at actual cost when the reply was billed but unusable", async () => {
    const id = await ownJob();
    h.letter.mockResolvedValue({ ok: false, message: "Claude returned no text.", actualCents: 2.4, billed: true });
    const r = await requestCoverLetter(null, form({ id: String(id) }));
    expect(r?.message).toMatch(/no text/);
    expect(h.rpc.mock.calls[1][1]).toMatchObject({ actual: 3 });
    expect(await h.stores.coverLetters.list("user-1", id)).toEqual([]);
  });

  it("settles a billed failure with unknown usage at the reservation, never 0", async () => {
    const id = await ownJob();
    h.letter.mockResolvedValue({ ok: false, message: "Claude declined.", billed: true });
    await requestCoverLetter(null, form({ id: String(id) }));
    const { reserved, actual } = h.rpc.mock.calls[1][1] as { reserved: number; actual: number };
    expect(actual).toBe(reserved);
    expect(actual).toBeGreaterThan(0);
  });

  it("settles 0 when no response arrived", async () => {
    const id = await ownJob();
    h.letter.mockResolvedValue({ ok: false, message: "Could not reach Anthropic. Try again shortly." });
    await requestCoverLetter(null, form({ id: String(id) }));
    expect(h.rpc.mock.calls[1][1]).toMatchObject({ actual: 0 });
    expect(await h.stores.coverLetters.list("user-1", id)).toEqual([]);
  });
});

describe("approve and edit cover letters (no model, no cap)", () => {
  async function seeded(body = "Dear team.") {
    const id = await ownJob();
    const d = await h.stores.coverLetters.create("user-1", id, body);
    return { id, d };
  }

  it("approve moves draft to approved and touches neither the cap nor the model", async () => {
    const { id, d } = await seeded();
    const r = await approveCoverLetter(null, form({ letterId: d.id, id: String(id) }));
    expect(r?.status).toBe("approved");
    const [after] = await h.stores.coverLetters.list("user-1", id);
    expect(after.status).toBe("approved");
    expect(after.approvedAt).toBeTruthy();
    expect(h.usageClientCalls).toBe(0);
    expect(h.letter).not.toHaveBeenCalled();
  });

  it("approve on an empty body is refused naming the field, and the letter stays draft", async () => {
    const { id, d } = await seeded();
    await h.stores.coverLetters.edit("user-1", d.id, "   ");
    const r = await approveCoverLetter(null, form({ letterId: d.id, id: String(id) }));
    expect(r?.message).toMatch(/body/);
    expect((await h.stores.coverLetters.list("user-1", id))[0].status).toBe("draft");
  });

  it("edit after approve returns status draft with approvedAt cleared", async () => {
    const { id, d } = await seeded();
    await approveCoverLetter(null, form({ letterId: d.id, id: String(id) }));
    const r = await editCoverLetter(null, form({ letterId: d.id, id: String(id), body: "Changed wording." }));
    expect(r?.status).toBe("saved");
    const [after] = await h.stores.coverLetters.list("user-1", id);
    expect(after).toMatchObject({ body: "Changed wording.", status: "draft" });
    expect(after.approvedAt).toBeUndefined();
    expect(h.usageClientCalls).toBe(0);
  });

  it("edit over the length cap throws naming the field only", async () => {
    const { id, d } = await seeded();
    const err = await editCoverLetter(null, form({ letterId: d.id, id: String(id), body: "secret-".repeat(Math.ceil((MAX_COVER_LETTER_CHARS + 1) / 7)) })).catch((e: Error) => e);
    expect((err as Error).message).toMatch(/body/);
    expect((err as Error).message).not.toContain("secret-");
  });

  it("user B cannot edit or approve user A's letter; A's letter is untouched", async () => {
    const { id, d } = await seeded();
    h.user = { id: "user-2", email: "other@example.test" };
    const e = await editCoverLetter(null, form({ letterId: d.id, id: String(id), body: "hijack" }));
    expect(e?.message).toMatch(/not found/i);
    const a = await approveCoverLetter(null, form({ letterId: d.id, id: String(id) }));
    expect(a?.message).toMatch(/not found/i);
    expect((await h.stores.coverLetters.list("user-1", id))[0]).toMatchObject({ body: "Dear team.", status: "draft" });
  });

  it("requires a signed-in user and a valid letter id", async () => {
    h.user = null;
    await expect(approveCoverLetter(null, form({ letterId: "x", id: "1" }))).rejects.toThrow(/REDIRECT \/sign-in/);
    h.user = { id: "user-1", email: "friend@example.test" };
    await expect(approveCoverLetter(null, form({ letterId: "not-a-uuid", id: "1" }))).rejects.toThrow(/letterId/);
  });
});

describe("the app never sends", () => {
  it("the action and model modules import no email, messaging or fetch client", () => {
    for (const f of ["./cover-letter-actions.ts", "../../../lib/ai/draft-cover-letter.ts"]) {
      const src = readFileSync(new URL(f, import.meta.url), "utf8");
      expect(src).not.toMatch(/nodemailer|sendgrid|resend|twilio|smtp|gmail|\bfetch\(|axios/i);
    }
  });
});
