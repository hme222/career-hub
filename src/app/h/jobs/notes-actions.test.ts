import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memoryStores } from "@/lib/stores/memory";
import type { Stores } from "@/lib/stores/types";

const h = vi.hoisted(() => ({
  stores: null as unknown as Stores,
  user: null as { id: string; email: string } | null,
  rpc: vi.fn(),
  summarize: vi.fn(),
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
vi.mock("@/lib/ai/summarize-notes", async () => {
  const real = await vi.importActual<typeof import("@/lib/ai/summarize-notes")>("@/lib/ai/summarize-notes");
  return { ...real, summarizeNotes: h.summarize };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));

import { MAX_NOTES_CHARS } from "@/lib/stores/types";
import { saveJob } from "./actions";
import { addNote } from "./notes-actions";

const form = (entries: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
};

async function makeJob(userId = "user-1"): Promise<number> {
  const rec = await h.stores.pipeline.add(userId, { title: "UX", company: "Acme", employerDomain: "", postingUrl: "", source: "manual", stage: "interview" });
  return rec.id;
}

beforeEach(() => {
  h.stores = memoryStores();
  h.user = { id: "user-1", email: "friend@example.test" };
  h.rpc.mockReset();
  h.summarize.mockReset();
  h.usageClientCalls = 0;
});
afterEach(() => vi.unstubAllEnvs());

describe("notes action with the cap at 0 (the default)", () => {
  it("answers with the plain AI-off message, calls nothing and saves nothing", async () => {
    const id = await makeJob();
    const r = await addNote(null, form({ id: String(id), notes: "Went well." }));
    expect(r?.message).toBe("AI is not turned on for you yet. Everything else in the hub still works.");
    expect(h.summarize).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.usageClientCalls).toBe(0);
    expect(await h.stores.notes.list("user-1", id)).toEqual([]);
  });
});

describe("notes action with a budget", () => {
  beforeEach(() => {
    vi.stubEnv("AI_CAP_PER_USER_CENTS", "500");
    vi.stubEnv("AI_CEILING_CENTS", "5000");
    h.rpc.mockResolvedValue({ data: true, error: null });
  });

  it("requires a signed-in user first", async () => {
    h.user = null;
    await expect(addNote(null, form({ id: "1", notes: "x" }))).rejects.toThrow(/REDIRECT \/sign-in/);
    expect(h.usageClientCalls).toBe(0);
  });

  it("reserves for the session user, summarizes, settles, and saves raw, summary and next focus", async () => {
    const id = await makeJob();
    h.summarize.mockResolvedValue({ ok: true, summary: "Good call.", nextFocus: "Prepare examples.", actualCents: 1.2 });
    const r = await addNote(null, form({ id: String(id), notes: "Spoke with the hiring manager.", user_id: "user-2", userId: "user-2" }));
    expect(r?.status).toBe("saved");
    expect(h.rpc.mock.calls[0][1]).toMatchObject({ p_user_id: "user-1", per_user_cap: 500, ceiling: 5000 });
    expect(h.rpc.mock.calls[1][1]).toMatchObject({ p_user_id: "user-1", actual: 2 });
    expect(h.summarize.mock.calls[0][0]).toMatchObject({ notes: "Spoke with the hiring manager.", job: { title: "UX", company: "Acme", stage: "interview" } });
    const [note] = await h.stores.notes.list("user-1", id);
    expect(note).toMatchObject({ pipelineId: id, raw: "Spoke with the hiring manager.", summary: "Good call.", nextFocus: "Prepare examples." });
    expect(await h.stores.notes.list("user-2", id)).toEqual([]);
  });

  it("throws a message naming the field, not the text, for over-long notes", async () => {
    const id = await makeJob();
    const text = "secret-note-".repeat(Math.ceil((MAX_NOTES_CHARS + 1) / 12));
    const err = await addNote(null, form({ id: String(id), notes: text })).catch((e: Error) => e);
    expect((err as Error).message).toMatch(/notes/);
    expect((err as Error).message).not.toContain("secret-note");
    expect(h.summarize).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("accepts notes exactly at the limit", async () => {
    const id = await makeJob();
    h.summarize.mockResolvedValue({ ok: true, summary: "S", nextFocus: "N", actualCents: 1 });
    const r = await addNote(null, form({ id: String(id), notes: "a".repeat(MAX_NOTES_CHARS) }));
    expect(r?.status).toBe("saved");
  });

  it("asks for notes and rejects a bad id without calling anything", async () => {
    const id = await makeJob();
    expect((await addNote(null, form({ id: String(id), notes: "  " })))?.message).toMatch(/notes/i);
    await expect(addNote(null, form({ id: "abc", notes: "x" }))).rejects.toThrow(/id/);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("user B cannot add notes on user A's job, and nothing is reserved or asked", async () => {
    const id = await makeJob("user-1");
    h.user = { id: "user-2", email: "other@example.test" };
    await expect(addNote(null, form({ id: String(id), notes: "sneaky" }))).rejects.toThrow(/REDIRECT \/h\/jobs$/);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.summarize).not.toHaveBeenCalled();
    expect(await h.stores.notes.list("user-1", id)).toEqual([]);
  });

  it("user B cannot list notes on user A's job", async () => {
    const id = await makeJob("user-1");
    h.summarize.mockResolvedValue({ ok: true, summary: "S", nextFocus: "N", actualCents: 1 });
    await addNote(null, form({ id: String(id), notes: "mine" }));
    expect(await h.stores.notes.list("user-1", id)).toHaveLength(1);
    expect(await h.stores.notes.list("user-2", id)).toEqual([]);
    await expect(h.stores.notes.add("user-2", id, { raw: "x", summary: "y", nextFocus: "z" })).rejects.toThrow(/not found/i);
  });

  it("does not summarize or save when the reservation is refused", async () => {
    const id = await makeJob();
    h.rpc.mockResolvedValue({ data: false, error: null });
    const r = await addNote(null, form({ id: String(id), notes: "n" }));
    expect(r?.message).toMatch(/not available/);
    expect(h.summarize).not.toHaveBeenCalled();
    expect(await h.stores.notes.list("user-1", id)).toEqual([]);
  });

  it("saves nothing and settles at actual cost when the model reply is malformed (billed)", async () => {
    const id = await makeJob();
    h.summarize.mockResolvedValue({ ok: false, message: "Claude's reply could not be read. Try again.", actualCents: 2.4, billed: true });
    const r = await addNote(null, form({ id: String(id), notes: "n" }));
    expect(r?.message).toMatch(/could not be read/);
    expect(h.rpc.mock.calls[1][1]).toMatchObject({ actual: 3 });
    expect(await h.stores.notes.list("user-1", id)).toEqual([]);
  });

  it("settles a billed failure with unknown usage at the reservation, never 0", async () => {
    const id = await makeJob();
    h.summarize.mockResolvedValue({ ok: false, message: "Claude returned no text.", billed: true });
    await addNote(null, form({ id: String(id), notes: "n" }));
    const { reserved, actual } = h.rpc.mock.calls[1][1] as { reserved: number; actual: number };
    expect(actual).toBe(reserved);
    expect(actual).toBeGreaterThan(0);
  });

  it("settles 0 when no response arrived", async () => {
    const id = await makeJob();
    h.summarize.mockResolvedValue({ ok: false, message: "Could not reach Anthropic. Try again shortly." });
    const r = await addNote(null, form({ id: String(id), notes: "n" }));
    expect(r?.message).toMatch(/Could not reach/);
    expect(h.rpc.mock.calls[1][1]).toMatchObject({ actual: 0 });
    expect(await h.stores.notes.list("user-1", id)).toEqual([]);
  });

  it("jobs still work (saveJob is untouched)", async () => {
    await expect(saveJob(null, form({ title: "UX", company: "Acme", description: "Posting text" }))).rejects.toThrow(/REDIRECT \/h\/jobs\/\d+/);
  });
});
