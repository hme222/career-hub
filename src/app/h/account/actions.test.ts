import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyProfile } from "@/lib/hosted/profile";
import { memoryStores } from "@/lib/stores/memory";
import type { Stores } from "@/lib/stores/types";

const h = vi.hoisted(() => ({
  stores: null as unknown as Stores,
  user: null as { id: string; email: string } | null,
  calls: [] as string[],
  rpcError: null as unknown,
  rpcThrows: false,
  signOutThrows: false,
}));
vi.mock("@/lib/hosted/auth", () => ({
  requireUser: async () => {
    if (!h.user) throw new Error("REDIRECT /sign-in");
    return h.user;
  },
  supabaseServer: async () => ({
    rpc: async (fn: string) => {
      h.calls.push(`rpc:${fn}`);
      if (h.rpcThrows) throw new Error("network");
      return { data: null, error: h.rpcError };
    },
    auth: {
      signOut: async () => {
        h.calls.push("signOut");
        if (h.signOutThrows) throw new Error("network");
        return { error: null };
      },
    },
  }),
}));
vi.mock("@/lib/stores/supabase", () => ({ supabaseStores: () => h.stores }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    h.calls.push(`redirect:${to}`);
    throw new Error(`REDIRECT ${to}`);
  },
  unstable_rethrow: (e: unknown) => {
    if (e instanceof Error && e.message.startsWith("REDIRECT ")) throw e;
  },
}));

import { signOutAction } from "@/lib/hosted/sign-out";
import { deleteAccountForm, deleteMyAccount, exportMyData } from "./actions";

const posting = { title: "UX Designer", company: "Acme", employerDomain: "acme.test", postingUrl: "https://acme.test/1", source: "manual" as const, stage: "saved" as const };
const form = (confirm: string) => {
  const fd = new FormData();
  fd.set("confirm", confirm);
  return fd;
};

beforeEach(() => {
  h.stores = memoryStores();
  h.user = { id: "user-1", email: "friend@example.test" };
  h.calls = [];
  h.rpcError = null;
  h.rpcThrows = false;
  h.signOutThrows = false;
});

describe("deleteMyAccount", () => {
  it.each(["", "delete", "Delete", "DELETE!", "DELET", " DELETE now"])("wrong word %j deletes nothing and calls nothing", async (word) => {
    await expect(deleteMyAccount(word)).rejects.toThrow(/Type DELETE/);
    expect(h.calls).toEqual([]);
  });

  it("requires a signed-in user before anything else", async () => {
    h.user = null;
    await expect(deleteMyAccount("DELETE")).rejects.toThrow(/REDIRECT \/sign-in/);
    expect(h.calls).toEqual([]);
  });

  it("with the exact word (trimmed) calls delete_self, then signs out, then goes to /sign-in", async () => {
    await expect(deleteMyAccount("  DELETE \n")).rejects.toThrow("REDIRECT /sign-in");
    expect(h.calls).toEqual(["rpc:delete_self", "signOut", "redirect:/sign-in"]);
  });

  it("a failed rpc names the step, shows no row values, and does not sign out", async () => {
    await saveSecretProfile();
    h.rpcError = { message: "duplicate key value violates unique constraint secret-city-Queens", code: "23505" };
    const err = await deleteMyAccount("DELETE").catch((e: Error) => e);
    expect((err as Error).message).toMatch(/step: delete account data/);
    expect((err as Error).message).not.toMatch(/secret|Queens|23505|friend@example/);
    expect(h.calls).toEqual(["rpc:delete_self"]);
  });

  it("an rpc that throws is reported the same way", async () => {
    h.rpcThrows = true;
    await expect(deleteMyAccount("DELETE")).rejects.toThrow(/step: delete account data/);
    expect(h.calls).toEqual(["rpc:delete_self"]);
  });

  it("still redirects when sign-out fails after the account is gone", async () => {
    h.signOutThrows = true;
    await expect(deleteMyAccount("DELETE")).rejects.toThrow("REDIRECT /sign-in");
    expect(h.calls).toEqual(["rpc:delete_self", "signOut", "redirect:/sign-in"]);
  });

  it("the form wrapper returns a message for a wrong word and lets the redirect through on success", async () => {
    expect(await deleteAccountForm(null, form("nope"))).toEqual({ message: expect.stringMatching(/Type DELETE/) });
    expect(h.calls).toEqual([]);
    await expect(deleteAccountForm(null, form("DELETE"))).rejects.toThrow("REDIRECT /sign-in");
    expect(h.calls).toContain("rpc:delete_self");
  });
});

async function saveSecretProfile() {
  const p = emptyProfile("friend@example.test");
  p.identity.city = "secret-city-Queens";
  await h.stores.profile.save("user-1", p);
}

describe("exportMyData", () => {
  it("requires a signed-in user", async () => {
    h.user = null;
    await expect(exportMyData()).rejects.toThrow(/REDIRECT \/sign-in/);
  });

  it("holds only the signed-in user's profile, jobs and chats, and no account fields", async () => {
    const mine = emptyProfile("friend@example.test");
    mine.identity.firstName = "Sam";
    await h.stores.profile.save("user-1", mine);
    await h.stores.pipeline.add("user-1", posting);
    await h.stores.chats.append("user-1", null, { question: "what next?", lines: ["apply"], source: "local" });

    const other = emptyProfile("other@example.test");
    other.identity.firstName = "Other-Person";
    await h.stores.profile.save("user-2", other);
    await h.stores.pipeline.add("user-2", { ...posting, company: "OtherCo", postingUrl: "https://other.test/1" });
    await h.stores.chats.append("user-2", null, { question: "other secret question", lines: [], source: "local" });

    const text = await exportMyData();
    const data = JSON.parse(text) as Record<string, unknown>;
    expect(Object.keys(data).sort()).toEqual(["chats", "coverLetters", "drafts", "exportedAt", "interviews", "jobs", "notes", "profile", "voice", "voiceSettings"]);
    expect(text).toContain("Sam");
    expect(text).toContain("Acme");
    expect(text).toContain("what next?");
    for (const leak of ["Other-Person", "OtherCo", "other secret question", "other@example.test", "user-2"]) expect(text).not.toContain(leak);
    // Excluded fields: user ids, usage internals. The user's own profile email stays.
    expect((data.profile as { identity: { email: string } }).identity.email).toBe("friend@example.test");
    for (const banned of ["user-1", "user_id", "userId", "ai_usage", "cents"]) expect(text).not.toContain(banned);
  });

  it("is valid JSON with empty sections for a brand-new user", async () => {
    const data = JSON.parse(await exportMyData()) as Record<string, unknown>;
    expect(data.profile).toBeNull();
    expect(data.jobs).toEqual([]);
    expect(data.chats).toEqual([]);
    expect(data.notes).toEqual([]);
    expect(data.drafts).toEqual([]);
    expect(data.coverLetters).toEqual([]);
    expect(data.interviews).toEqual([]);
  });

  it("includes the user's own notes and drafts and none of another user's, with no user_id keys", async () => {
    const mine = await h.stores.pipeline.add("user-1", posting);
    await h.stores.notes.add("user-1", mine.id, { raw: "my-raw-note", summary: "my-summary", nextFocus: "my-focus" });
    const draft = await h.stores.drafts.create("user-1", mine.id, "my-draft-body");
    await h.stores.drafts.approve("user-1", draft.id);
    const theirs = await h.stores.pipeline.add("user-2", { ...posting, company: "OtherCo", postingUrl: "https://other.test/1" });
    await h.stores.notes.add("user-2", theirs.id, { raw: "other-raw-note", summary: "other-summary", nextFocus: "other-focus" });
    await h.stores.drafts.create("user-2", theirs.id, "other-draft-body");

    const text = await exportMyData();
    const data = JSON.parse(text) as { notes: Record<string, unknown>[]; drafts: Record<string, unknown>[] };
    expect(data.notes).toHaveLength(1);
    expect(data.notes[0]).toMatchObject({ raw: "my-raw-note", summary: "my-summary", nextFocus: "my-focus", pipelineId: mine.id });
    expect(typeof data.notes[0].createdAt).toBe("string");
    expect(data.drafts).toHaveLength(1);
    expect(data.drafts[0]).toMatchObject({ body: "my-draft-body", status: "approved", pipelineId: mine.id });
    expect(typeof data.drafts[0].createdAt).toBe("string");
    expect(typeof data.drafts[0].approvedAt).toBe("string");
    for (const leak of ["other-raw-note", "other-summary", "other-focus", "other-draft-body", "user-2"]) expect(text).not.toContain(leak);
    for (const banned of ["user-1", "user_id", "userId"]) expect(text).not.toContain(banned);
  });
});

describe("exportMyData cover letters section", () => {
  it("holds the user's own letters with status and stamps, never another user's, with no user_id keys", async () => {
    const mine = await h.stores.pipeline.add("user-1", posting);
    const a = await h.stores.coverLetters.create("user-1", mine.id, "my-letter-one");
    await h.stores.coverLetters.approve("user-1", a.id);
    await h.stores.coverLetters.create("user-1", mine.id, "my-letter-two");
    const theirs = await h.stores.pipeline.add("user-2", { ...posting, company: "OtherCo", postingUrl: "https://other.test/1" });
    await h.stores.coverLetters.create("user-2", theirs.id, "other-letter-body");

    const text = await exportMyData();
    const data = JSON.parse(text) as { coverLetters: Record<string, unknown>[] };
    expect(data.coverLetters.map((l) => l.body)).toEqual(["my-letter-one", "my-letter-two"]);
    expect(data.coverLetters[0]).toMatchObject({ status: "approved", pipelineId: mine.id });
    expect(typeof data.coverLetters[0].approvedAt).toBe("string");
    expect(data.coverLetters[1]).toMatchObject({ status: "draft" });
    expect(text).not.toContain("other-letter-body");
    for (const banned of ["user-1", "user-2", "user_id", "userId"]) expect(text).not.toContain(banned);
  });
});

describe("exportMyData voice section", () => {
  it("is null with no sample, holds the user's own sample and time, and never another user's", async () => {
    expect((JSON.parse(await exportMyData()) as { voice: unknown }).voice).toBeNull();
    await h.stores.voice.save("user-1", "my-voice-sample");
    await h.stores.voice.save("user-2", "other-voice-sample");
    const text = await exportMyData();
    const data = JSON.parse(text) as { voice: Record<string, unknown> };
    expect(data.voice).toMatchObject({ sample: "my-voice-sample" });
    expect(typeof data.voice.updatedAt).toBe("string");
    expect(Object.keys(data.voice).sort()).toEqual(["sample", "updatedAt"]);
    expect(text).not.toContain("other-voice-sample");
    for (const banned of ["user-1", "user-2", "user_id", "userId"]) expect(text).not.toContain(banned);
  });
});

describe("exportMyData interviews section", () => {
  it("holds the user's own interviews with transcript and feedback, never another user's, with no user_id keys", async () => {
    const mine = await h.stores.pipeline.add("user-1", posting);
    const i = await h.stores.interviews.start("user-1", mine.id);
    await h.stores.interviews.append("user-1", i.id, 0, [{ role: "interviewer", text: "my-question" }]);
    await h.stores.interviews.finish("user-1", i.id, 1, [{ role: "candidate", text: "my-answer" }], "my-feedback");
    await h.stores.interviews.start("user-1", mine.id);
    const theirs = await h.stores.pipeline.add("user-2", { ...posting, company: "OtherCo", postingUrl: "https://other.test/1" });
    const o = await h.stores.interviews.start("user-2", theirs.id);
    await h.stores.interviews.append("user-2", o.id, 0, [{ role: "interviewer", text: "other-question" }]);

    const text = await exportMyData();
    const data = JSON.parse(text) as { interviews: Record<string, unknown>[] };
    expect(data.interviews).toHaveLength(2);
    expect(data.interviews[0]).toMatchObject({
      pipelineId: mine.id,
      done: true,
      feedback: "my-feedback",
      transcript: [{ role: "interviewer", text: "my-question" }, { role: "candidate", text: "my-answer" }],
    });
    expect(typeof data.interviews[0].createdAt).toBe("string");
    expect(data.interviews[1]).toMatchObject({ done: false, transcript: [] });
    expect(text).not.toContain("other-question");
    for (const banned of ["user-1", "user-2", "user_id", "userId"]) expect(text).not.toContain(banned);
  });
});

describe("signOutAction", () => {
  it("signs out and goes to /sign-in, even if sign-out throws", async () => {
    await expect(signOutAction()).rejects.toThrow("REDIRECT /sign-in");
    h.calls = [];
    h.signOutThrows = true;
    await expect(signOutAction()).rejects.toThrow("REDIRECT /sign-in");
    expect(h.calls).toEqual(["signOut", "redirect:/sign-in"]);
  });
});

describe("exportMyData voiceSettings section", () => {
  it("is null until set, then holds the user's own setting and time, and never another user's", async () => {
    await h.stores.voice.setLearn("user-2", true);
    const before = JSON.parse(await exportMyData()) as { voiceSettings: unknown };
    expect(before.voiceSettings).toBeNull();
    await h.stores.voice.setLearn("user-1", false);
    expect((JSON.parse(await exportMyData()) as { voiceSettings: unknown }).voiceSettings).toMatchObject({ learnFromApproved: false });
    await h.stores.voice.setLearn("user-1", true);
    const text = await exportMyData();
    const data = JSON.parse(text) as { voiceSettings: Record<string, unknown> };
    expect(data.voiceSettings).toMatchObject({ learnFromApproved: true });
    expect(typeof data.voiceSettings.updatedAt).toBe("string");
    expect(Object.keys(data.voiceSettings).sort()).toEqual(["learnFromApproved", "updatedAt"]);
    for (const banned of ["user-1", "user-2", "user_id", "userId"]) expect(text).not.toContain(banned);
  });
});
