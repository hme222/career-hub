import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { memoryStores } from "@/lib/stores/memory";
import { MAX_VOICE_CHARS, type Stores } from "@/lib/stores/types";

const h = vi.hoisted(() => ({
  stores: null as unknown as Stores,
  user: null as { id: string; email: string } | null,
  capUsed: vi.fn(),
}));
vi.mock("@/lib/hosted/auth", () => ({
  requireUser: async () => {
    if (!h.user) throw new Error("REDIRECT /sign-in");
    return h.user;
  },
  supabaseServer: async () => ({}),
}));
vi.mock("@/lib/stores/supabase", () => ({ supabaseStores: () => h.stores }));
// Any use of the spend cap is recorded; a voice save or remove must never touch it.
vi.mock("@/lib/hosted/cap", () => ({
  capConfig: () => (h.capUsed(), { perUserCents: 0, ceilingCents: 0 }),
  capDeps: () => (h.capUsed(), {}),
  estimateCents: () => (h.capUsed(), 1),
  withAiBudget: async () => (h.capUsed(), { ok: false, message: "cap" }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { removeVoice, saveVoice, setLearnFromApproved } from "./voice-actions";

const form = (entries: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
};

beforeEach(() => {
  h.stores = memoryStores();
  h.user = { id: "user-1", email: "friend@example.test" };
  h.capUsed.mockReset();
});

describe("saveVoice", () => {
  it("requires a signed-in user first", async () => {
    h.user = null;
    await expect(saveVoice(null, form({ sample: "hi" }))).rejects.toThrow(/REDIRECT \/sign-in/);
    await expect(removeVoice(null, form({}))).rejects.toThrow(/REDIRECT \/sign-in/);
  });

  it("trims and saves for the session user, ignoring any user_id in the form", async () => {
    const r = await saveVoice(null, form({ sample: "  Hey there, short and warm.  \n", user_id: "user-2", userId: "user-2" }));
    expect(r).toMatchObject({ status: "saved" });
    expect(await h.stores.voice.get("user-1")).toBe("Hey there, short and warm.");
    expect(await h.stores.voice.get("user-2")).toBeNull();
  });

  it("accepts exactly MAX_VOICE_CHARS and replaces an earlier sample", async () => {
    await saveVoice(null, form({ sample: "old" }));
    const r = await saveVoice(null, form({ sample: "x".repeat(MAX_VOICE_CHARS) }));
    expect(r).toMatchObject({ status: "saved" });
    expect((await h.stores.voice.get("user-1"))?.length).toBe(MAX_VOICE_CHARS);
  });

  it("over MAX_VOICE_CHARS throws naming the field and never containing the text; nothing is saved", async () => {
    await saveVoice(null, form({ sample: "kept" }));
    const err = await saveVoice(null, form({ sample: "secret".repeat(MAX_VOICE_CHARS) })).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toMatch(/sample/);
    expect((err as Error).message).not.toContain("secret");
    expect(await h.stores.voice.get("user-1")).toBe("kept");
  });

  it("empty or blank after trim removes the sample (documented choice: save-empty means remove)", async () => {
    await saveVoice(null, form({ sample: "mine" }));
    const r = await saveVoice(null, form({ sample: "  \n " }));
    expect(r).toMatchObject({ status: "removed" });
    expect(await h.stores.voice.get("user-1")).toBeNull();
    expect(await saveVoice(null, form({}))).toMatchObject({ status: "removed" });
  });

  it("calls no AI and uses no cap", async () => {
    await saveVoice(null, form({ sample: "mine" }));
    await removeVoice(null, form({}));
    expect(h.capUsed).not.toHaveBeenCalled();
  });
});

describe("removeVoice", () => {
  it("removes only the session user's sample", async () => {
    await h.stores.voice.save("user-1", "mine");
    await h.stores.voice.save("user-2", "theirs");
    const r = await removeVoice(null, form({ user_id: "user-2" }));
    expect(r).toMatchObject({ status: "removed" });
    expect(await h.stores.voice.get("user-1")).toBeNull();
    expect(await h.stores.voice.get("user-2")).toBe("theirs");
  });

  it("with nothing saved is not an error", async () => {
    expect(await removeVoice(null, form({}))).toMatchObject({ status: "removed" });
  });
});

describe("setLearnFromApproved", () => {
  it("requires a signed-in user first", async () => {
    h.user = null;
    await expect(setLearnFromApproved(null, form({ learn: "on" }))).rejects.toThrow(/REDIRECT \/sign-in/);
  });

  it("is off by default", async () => {
    expect(await h.stores.voice.getLearn("user-1")).toBe(false);
  });

  it("turning it on and off persists for the session user", async () => {
    expect(await setLearnFromApproved(null, form({ learn: "on" }))).toMatchObject({ status: "learn-on" });
    expect(await h.stores.voice.getLearn("user-1")).toBe(true);
    expect(await setLearnFromApproved(null, form({ learn: "off" }))).toMatchObject({ status: "learn-off" });
    expect(await h.stores.voice.getLearn("user-1")).toBe(false);
    // A missing or unknown value means off: only the exact "on" turns it on.
    await setLearnFromApproved(null, form({ learn: "on" }));
    await setLearnFromApproved(null, form({}));
    expect(await h.stores.voice.getLearn("user-1")).toBe(false);
    await setLearnFromApproved(null, form({ learn: "yes please" }));
    expect(await h.stores.voice.getLearn("user-1")).toBe(false);
  });

  it("ignores any user id in the form: a forged id never changes another user's setting", async () => {
    await setLearnFromApproved(null, form({ learn: "on", user_id: "user-2", userId: "user-2" }));
    expect(await h.stores.voice.getLearn("user-1")).toBe(true);
    expect(await h.stores.voice.getLearn("user-2")).toBe(false);
    await h.stores.voice.setLearn("user-2", true);
    await setLearnFromApproved(null, form({ learn: "off", user_id: "user-2" }));
    expect(await h.stores.voice.getLearn("user-2")).toBe(true);
  });

  it("leaves the writing sample alone and calls no AI and no cap", async () => {
    await h.stores.voice.save("user-1", "mine");
    await setLearnFromApproved(null, form({ learn: "on" }));
    await setLearnFromApproved(null, form({ learn: "off" }));
    expect(await h.stores.voice.get("user-1")).toBe("mine");
    expect(h.capUsed).not.toHaveBeenCalled();
  });
});

describe("the module", () => {
  it("never imports the model, the cap or an outbound client", () => {
    const src = readFileSync(`${__dirname}/voice-actions.ts`, "utf8");
    expect(src).not.toMatch(/@\/lib\/ai\/|hosted\/cap|usage-client|fetch\(|nodemailer|resend/);
  });
});
