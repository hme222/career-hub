import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memoryStores } from "@/lib/stores/memory";
import type { Stores } from "@/lib/stores/types";

const h = vi.hoisted(() => ({
  stores: null as unknown as Stores,
  user: null as { id: string; email: string } | null,
  rpc: vi.fn(),
  ask: vi.fn(),
  usageClientCalls: 0,
  usageClientThrows: false,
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
    if (h.usageClientThrows) throw new Error("The AI usage client is not configured on the server.");
    return { rpc: h.rpc };
  },
}));
vi.mock("@/lib/ai/ask-friend", async () => {
  const real = await vi.importActual<typeof import("@/lib/ai/ask-friend")>("@/lib/ai/ask-friend");
  return { ...real, askFriend: h.ask };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));

import { saveJob } from "../jobs/actions";
import { saveProfile } from "../profile/actions";
import { askHub } from "./actions";
import { FRIEND_SYSTEM, friendRequestText, MAX_FRIEND_OUTPUT_TOKENS } from "@/lib/ai/ask-friend";
import { estimateCents } from "@/lib/hosted/cap";

const form = (entries: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
};

beforeEach(() => {
  h.stores = memoryStores();
  h.user = { id: "user-1", email: "friend@example.test" };
  h.rpc.mockReset();
  h.ask.mockReset();
  h.usageClientCalls = 0;
  h.usageClientThrows = false;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("hosted chat action with the cap at 0 (the default)", () => {
  it("answers with the plain AI-off message and calls nothing", async () => {
    const r = await askHub(null, form({ question: "What is due?" }));
    expect(r?.message).toBe("AI is not turned on for you yet. Everything else in the hub still works.");
    expect(h.ask).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.usageClientCalls).toBe(0);
    expect(await h.stores.chats.list("user-1")).toEqual([]);
  });

  it("is off when only one of the two limits is set", async () => {
    vi.stubEnv("AI_CAP_PER_USER_CENTS", "100");
    expect((await askHub(null, form({ question: "hi" })))?.message).toMatch(/not turned on/);
    expect(h.ask).not.toHaveBeenCalled();
  });

  it("profile and jobs still work", async () => {
    expect((await saveProfile(null, form({ firstName: "Sam" })))?.status).toBe("saved");
    await expect(saveJob(null, form({ title: "UX", company: "Acme", description: "Posting text" }))).rejects.toThrow(/REDIRECT \/h\/jobs\/\d+/);
    expect(await h.stores.pipeline.list("user-1")).toHaveLength(1);
  });
});

describe("hosted chat action with a budget", () => {
  beforeEach(() => {
    vi.stubEnv("AI_CAP_PER_USER_CENTS", "500");
    vi.stubEnv("AI_CEILING_CENTS", "5000");
  });

  it("requires a signed-in user first", async () => {
    h.user = null;
    await expect(askHub(null, form({ question: "hi" }))).rejects.toThrow(/REDIRECT \/sign-in/);
    expect(h.usageClientCalls).toBe(0);
  });

  it("reserves for the session user, asks, settles, and saves the turn", async () => {
    h.rpc.mockResolvedValue({ data: true, error: null });
    h.ask.mockResolvedValue({ ok: true, text: "Nothing is due.\nAll quiet.", costLabel: "about $0.01", actualCents: 1.2 });
    await saveJob(null, form({ title: "UX", company: "Acme", description: "Posting text" })).catch(() => undefined);

    const err = await askHub(null, form({ question: "What is due?", user_id: "user-2", userId: "user-2" })).catch((e: Error) => e);
    expect((err as Error).message).toMatch(/^REDIRECT \/h\/chat\?chat=/);

    // The cap calls reserve first, then settle (the function names live only in the cap module).
    const reserve = h.rpc.mock.calls[0];
    expect(reserve[1]).toMatchObject({ p_user_id: "user-1", per_user_cap: 500, ceiling: 5000 });
    expect(h.rpc.mock.calls[1][1]).toMatchObject({ p_user_id: "user-1", actual: 2 });
    expect(h.ask.mock.calls[0][0].snapshotJson).toContain("Acme");

    const [summary] = await h.stores.chats.list("user-1");
    expect(summary.claude).toBe(true);
    const chat = (await h.stores.chats.get("user-1", summary.id))!;
    expect(chat.turns[0]).toMatchObject({ question: "What is due?", lines: ["Nothing is due.", "All quiet."], source: "claude" });
    expect(await h.stores.chats.list("user-2")).toEqual([]);
  });

  it("continues a chat and sends its earlier turns as history", async () => {
    h.rpc.mockResolvedValue({ data: true, error: null });
    h.ask.mockResolvedValue({ ok: true, text: "ok", costLabel: "about $0.01", actualCents: 1 });
    const id = await h.stores.chats.append("user-1", null, { question: "first?", lines: ["one"], source: "claude" });
    await askHub(null, form({ question: "second?", chatId: id })).catch(() => undefined);
    expect(h.ask.mock.calls[0][0].history).toEqual([{ q: "first?", a: "one" }]);
    expect((await h.stores.chats.get("user-1", id))!.turns).toHaveLength(2);
  });

  it("reserves at the escaped size of the exact message sent: a snapshot full of < is not under-counted", async () => {
    h.rpc.mockResolvedValue({ data: true, error: null });
    h.ask.mockResolvedValue({ ok: true, text: "ok", costLabel: "about $0.01", actualCents: 1 });
    for (let i = 0; i < 20; i++) {
      await saveJob(null, form({ title: `Role ${i}`, company: "Acme", description: "<".repeat(200) })).catch(() => undefined);
    }
    await askHub(null, form({ question: "What is <due>?" })).catch(() => undefined);
    const sent = h.ask.mock.calls[0][0];
    const reserved = h.rpc.mock.calls[0][1].est_cents as number;
    expect(reserved).toBe(estimateCents(FRIEND_SYSTEM + friendRequestText(sent), MAX_FRIEND_OUTPUT_TOKENS));
    // Each "<" goes out as the six bytes of \u003c: the reservation covers that, not the raw snapshot length.
    const rawSized = estimateCents(FRIEND_SYSTEM + sent.snapshotJson + sent.question, MAX_FRIEND_OUTPUT_TOKENS);
    expect(reserved).toBeGreaterThan(rawSized);
  });

  it("refuses with the cap message, asks nothing and saves nothing when the usage client cannot be built", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.usageClientThrows = true;
    const r = await askHub(null, form({ question: "hi" }));
    expect(r?.message).toMatch(/not available/);
    expect(h.ask).not.toHaveBeenCalled();
    expect(await h.stores.chats.list("user-1")).toEqual([]);
  });

  it("does not ask or save when the reservation is refused", async () => {
    h.rpc.mockResolvedValue({ data: false, error: null });
    const r = await askHub(null, form({ question: "hi" }));
    expect(r?.message).toMatch(/not available/);
    expect(h.ask).not.toHaveBeenCalled();
    expect(await h.stores.chats.list("user-1")).toEqual([]);
  });

  it("releases the reservation and saves nothing when Claude fails", async () => {
    h.rpc.mockResolvedValue({ data: true, error: null });
    h.ask.mockResolvedValue({ ok: false, message: "Could not reach Anthropic. Try again shortly." });
    const r = await askHub(null, form({ question: "hi" }));
    expect(r?.message).toMatch(/Could not reach/);
    expect(h.rpc.mock.calls[1][1]).toMatchObject({ actual: 0 });
    expect(await h.stores.chats.list("user-1")).toEqual([]);
  });

  it("settles a billed refusal at its actual cost, not 0", async () => {
    h.rpc.mockResolvedValue({ data: true, error: null });
    h.ask.mockResolvedValue({ ok: false, message: "Claude declined to answer that one.", actualCents: 2.4, billed: true });
    const r = await askHub(null, form({ question: "hi" }));
    expect(r?.message).toMatch(/declined/);
    expect(h.rpc.mock.calls[1][1]).toMatchObject({ actual: 3 });
    expect(await h.stores.chats.list("user-1")).toEqual([]);
  });

  it("settles a billed empty reply at the reservation when usage is unknown, never 0", async () => {
    h.rpc.mockResolvedValue({ data: true, error: null });
    h.ask.mockResolvedValue({ ok: false, message: "Claude returned no text.", billed: true });
    await askHub(null, form({ question: "hi" }));
    const { reserved, actual } = h.rpc.mock.calls[1][1] as { reserved: number; actual: number };
    expect(actual).toBe(reserved);
    expect(actual).toBeGreaterThan(0);
  });

  it("settles 0 when no response arrived (a thrown or connection error)", async () => {
    h.rpc.mockResolvedValue({ data: true, error: null });
    h.ask.mockResolvedValue({ ok: false, message: "Could not reach Anthropic. Try again shortly." });
    await askHub(null, form({ question: "hi" }));
    expect(h.rpc.mock.calls[1][1]).toMatchObject({ actual: 0 });
  });

  it("throws a message naming the key, not the value, for an over-long question", async () => {
    const err = await askHub(null, form({ question: "secret-q-".repeat(200) })).catch((e: Error) => e);
    expect((err as Error).message).toMatch(/question/);
    expect((err as Error).message).not.toContain("secret-q");
  });

  it("asks for a question", async () => {
    expect((await askHub(null, form({ question: "  " })))?.message).toMatch(/question/i);
    expect(h.rpc).not.toHaveBeenCalled();
  });
});
