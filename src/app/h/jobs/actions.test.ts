import { beforeEach, describe, expect, it, vi } from "vitest";
import { memoryStores } from "@/lib/stores/memory";
import type { Stores } from "@/lib/stores/types";

const h = vi.hoisted(() => ({ stores: null as unknown as Stores, user: null as { id: string; email: string } | null }));
vi.mock("@/lib/hosted/auth", () => ({
  requireUser: async () => {
    if (!h.user) throw new Error("REDIRECT /sign-in");
    return h.user;
  },
  supabaseServer: async () => ({}),
}));
vi.mock("@/lib/stores/supabase", () => ({ supabaseStores: () => h.stores }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));

import { saveJob } from "./actions";

const form = (entries: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
};
const posting = { title: "UX Designer", company: "Acme", description: "Design things for patients." };
/** The action redirects on success; the mock turns that into a throw we can read. */
const redirected = async (p: Promise<unknown>) => {
  const e = await p.then(() => null, (x: Error) => x);
  const m = /^REDIRECT (.+)$/.exec(e?.message ?? "");
  return m?.[1];
};

beforeEach(() => {
  h.stores = memoryStores();
  h.user = { id: "user-1", email: "friend@example.test" };
});

describe("hosted jobs action: add", () => {
  it("requires a signed-in user first", async () => {
    h.user = null;
    await expect(saveJob(null, form(posting))).rejects.toThrow(/REDIRECT \/sign-in/);
    expect(await h.stores.pipeline.list("user-1")).toEqual([]);
  });

  it("adds a job from pasted text and goes to its page; no link, always manual", async () => {
    const to = await redirected(saveJob(null, form({ ...posting, postingUrl: "https://evil.example/x", source: "email", employerDomain: "evil.example" })));
    const [job] = await h.stores.pipeline.list("user-1");
    expect(to).toBe(`/h/jobs/${job.id}`);
    expect(job).toMatchObject({ title: "UX Designer", company: "Acme", stage: "saved", source: "manual", postingUrl: "", employerDomain: "" });
  });

  it("ignores user_id, and saves under the session user only", async () => {
    await redirected(saveJob(null, form({ ...posting, user_id: "user-2", userId: "user-2" })));
    expect(await h.stores.pipeline.list("user-2")).toEqual([]);
    expect(await h.stores.pipeline.list("user-1")).toHaveLength(1);
  });

  it("asks for each required field", async () => {
    expect((await saveJob(null, form({ ...posting, title: "  " })))?.error).toMatch(/title/i);
    expect((await saveJob(null, form({ ...posting, company: "" })))?.error).toMatch(/company/i);
    expect((await saveJob(null, form({ ...posting, description: "" })))?.error).toMatch(/posting/i);
    expect(await h.stores.pipeline.list("user-1")).toEqual([]);
  });

  it("throws a message naming the key, not the value, for an over-long title", async () => {
    const err = await saveJob(null, form({ ...posting, title: "secret-title-".repeat(100) })).catch((e: Error) => e);
    expect((err as Error).message).toMatch(/title/);
    expect((err as Error).message).not.toContain("secret-title");
  });

  it("allows a long pasted description but not an absurd one", async () => {
    expect(await redirected(saveJob(null, form({ ...posting, description: "x ".repeat(5000) })))).toMatch(/^\/h\/jobs\/\d+$/);
    await expect(saveJob(null, form({ ...posting, title: "Other", description: "x".repeat(30_001) }))).rejects.toThrow(/description/);
  });

  it("rejects prototype keys as a closed reason", async () => {
    for (const k of ["constructor", "__proto__", "toString"]) {
      await expect(saveJob(null, form({ ...posting, stage: "closed", closedReason: k }))).rejects.toThrow(/closedReason/);
    }
    expect(await h.stores.pipeline.list("user-1")).toEqual([]);
  });

  it("rejects an unknown stage and a bad id", async () => {
    await expect(saveJob(null, form({ ...posting, stage: "hired!" }))).rejects.toThrow(/stage/);
    await expect(saveJob(null, form({ ...posting, id: "abc" }))).rejects.toThrow(/id/);
  });

  it("points at the existing job when the same role at the same company is added twice", async () => {
    await redirected(saveJob(null, form(posting)));
    const [first] = await h.stores.pipeline.list("user-1");
    const r = await saveJob(null, form({ ...posting, title: " ux designer", company: "ACME" }));
    expect(r).toEqual({ error: "You already saved this role at this company.", existingId: first.id });
    expect(await h.stores.pipeline.list("user-1")).toHaveLength(1);
  });

  it("keeps a closed reason only for a closed job", async () => {
    await redirected(saveJob(null, form({ ...posting, stage: "closed", closedReason: "rejected" })));
    const [job] = await h.stores.pipeline.list("user-1");
    expect(job.notes).toBe("Closed reason: Rejected");
  });

  it("rejects an impossible follow-up date", async () => {
    expect((await saveJob(null, form({ ...posting, nextFollowUp: "2026-02-31" })))?.error).toMatch(/date/i);
  });

  it("strips invisible characters from the posting text", async () => {
    await redirected(saveJob(null, form({ ...posting, description: `Great​ role` })));
    const [job] = await h.stores.pipeline.list("user-1");
    expect(job.description).toBe("Great role");
  });
});

describe("hosted jobs action: edit", () => {
  beforeEach(async () => {
    await redirected(saveJob(null, form(posting)));
  });

  it("updates the job and goes to its page", async () => {
    const [job] = await h.stores.pipeline.list("user-1");
    const to = await redirected(saveJob(null, form({ id: String(job.id), ...posting, title: "Senior UX Designer", stage: "applied", userId: "user-2" })));
    expect(to).toBe(`/h/jobs/${job.id}`);
    const after = (await h.stores.pipeline.get("user-1", job.id))!;
    expect(after.title).toBe("Senior UX Designer");
    expect(after.stage).toBe("applied");
    expect(after.nextFollowUp).toBeUndefined();
  });

  it("sends an id that is not this user's to the list, and changes nothing", async () => {
    h.user = { id: "user-2", email: "other@example.test" };
    const [job] = await h.stores.pipeline.list("user-1");
    expect(await redirected(saveJob(null, form({ id: String(job.id), ...posting, title: "Hijacked" })))).toBe("/h/jobs");
    expect((await h.stores.pipeline.get("user-1", job.id))!.title).toBe("UX Designer");
  });

  it("clears the closed reason when a job is reopened", async () => {
    const [job] = await h.stores.pipeline.list("user-1");
    await redirected(saveJob(null, form({ id: String(job.id), ...posting, stage: "closed", closedReason: "withdrawn" })));
    expect((await h.stores.pipeline.get("user-1", job.id))!.notes).toBe("Closed reason: I withdrew");
    await redirected(saveJob(null, form({ id: String(job.id), ...posting, stage: "interview" })));
    expect((await h.stores.pipeline.get("user-1", job.id))!.notes).toBeUndefined();
  });

  it("lets an Applied job's follow-up be cleared even though the form resends the stage", async () => {
    const [job] = await h.stores.pipeline.list("user-1");
    await redirected(saveJob(null, form({ id: String(job.id), ...posting, stage: "applied", nextFollowUp: "2026-12-20" })));
    expect((await h.stores.pipeline.get("user-1", job.id))!.nextFollowUp).toBe("2026-12-20");
    await redirected(saveJob(null, form({ id: String(job.id), ...posting, stage: "applied", nextFollowUp: "" })));
    expect((await h.stores.pipeline.get("user-1", job.id))!.nextFollowUp).toBeUndefined();
  });
});
