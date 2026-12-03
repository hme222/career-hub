import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const signedIn = vi.fn();
vi.mock("@/lib/dashboard/session", () => ({ isOwnerSignedIn: () => signedIn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() })); // addToPipeline in the same module still calls it

let file: string;
let actions: typeof import("./actions");
let loadDismissed: typeof import("@/lib/dashboard/dismissed").loadDismissed;

const form = (entries: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
};

beforeEach(async () => {
  file = path.join(await mkdtemp(path.join(tmpdir(), "mail-actions-")), "dismissed-mail.json");
  vi.stubEnv("CAREER_HUB_DISMISSED_PATH", file);
  vi.resetModules();
  actions = await import("./actions");
  ({ loadDismissed } = await import("@/lib/dashboard/dismissed"));
  signedIn.mockReset();
});

describe("Done and Undo actions", () => {
  it("refuses when not signed in and writes nothing", async () => {
    signedIn.mockResolvedValue(false);
    await expect(actions.markMailDone(form({ threadId: "abcdef12", seenAt: "2026-11-01T10:00:00.000Z" }))).rejects.toThrow("Not authorized.");
    await expect(actions.undoMailDone(form({ threadId: "abcdef12" }))).rejects.toThrow("Not authorized.");
    expect(await loadDismissed(file)).toEqual({});
  });
  it("rejects a forged thread id", async () => {
    signedIn.mockResolvedValue(true);
    await expect(actions.markMailDone(form({ threadId: "../x", seenAt: "2026-11-01T10:00:00.000Z" }))).rejects.toThrow("Unknown email.");
    await expect(actions.markMailDone(form({ threadId: "abcdef12" }))).rejects.toThrow("Unknown email.");
    expect(await loadDismissed(file)).toEqual({});
  });
  it("marks done and undoes", async () => {
    signedIn.mockResolvedValue(true);
    await actions.markMailDone(form({ threadId: "abcdef12", seenAt: "2026-11-01T10:00:00.000Z" }));
    expect(await loadDismissed(file)).toEqual({ abcdef12: "2026-11-01T10:00:00.000Z" });
    await actions.undoMailDone(form({ threadId: "abcdef12" }));
    expect(await loadDismissed(file)).toEqual({});
  });
});

describe("changeJobStage", () => {
  let jobsFile: string;
  let pipeline: typeof import("@/lib/jobs/pipeline");
  const withDb = <T,>(fn: (db: ReturnType<typeof pipeline.openPipeline>) => T): T => {
    const db = pipeline.openPipeline(jobsFile);
    try {
      return fn(db);
    } finally {
      db.close();
    }
  };
  const seed = (notes?: string) =>
    withDb((db) => db.add({ title: "Product Designer", company: "Acme", employerDomain: "acme.test", postingUrl: "https://acme.test/jobs/1", source: "manual", stage: "applied", appliedOn: "2026-11-01", notes }).id);
  const read = (id: number) => withDb((db) => db.list().find((j) => j.id === id)!);

  beforeEach(async () => {
    jobsFile = path.join(await mkdtemp(path.join(tmpdir(), "stage-actions-")), "jobs.sqlite");
    vi.doMock("@/lib/jobs/pipeline", async () => {
      const real = await vi.importActual<typeof import("@/lib/jobs/pipeline")>("@/lib/jobs/pipeline");
      return { ...real, openPipeline: () => real.openPipeline(jobsFile) };
    });
    vi.resetModules();
    actions = await import("./actions");
    pipeline = await vi.importActual<typeof import("@/lib/jobs/pipeline")>("@/lib/jobs/pipeline");
  });

  it("refuses when not signed in and changes nothing", async () => {
    const id = seed();
    signedIn.mockResolvedValue(false);
    await expect(actions.changeJobStage(form({ id: String(id), stage: "interview" }))).rejects.toThrow("Not authorized.");
    expect(read(id).stage).toBe("applied");
  });

  it("moves a job to a new stage and returns the old one for Undo", async () => {
    const id = seed("Saved from LinkedIn.");
    signedIn.mockResolvedValue(true);
    expect(await actions.changeJobStage(form({ id: String(id), stage: "interview" }))).toEqual({ stage: "interview", previous: "applied", previousReason: undefined });
    expect(read(id)).toMatchObject({ stage: "interview", notes: "Saved from LinkedIn." });
  });

  it("closing with a reason keeps the notes; Undo reopens and drops only the reason line", async () => {
    const id = seed("Saved from LinkedIn.");
    signedIn.mockResolvedValue(true);
    await actions.changeJobStage(form({ id: String(id), stage: "closed", closedReason: "rejected" }));
    expect(read(id)).toMatchObject({ stage: "closed", notes: "Closed reason: Rejected\nSaved from LinkedIn." });
    expect(await actions.changeJobStage(form({ id: String(id), stage: "applied" }))).toEqual({ stage: "applied", previous: "closed", previousReason: "rejected" });
    expect(read(id)).toMatchObject({ stage: "applied", notes: "Saved from LinkedIn." });
  });

  it("rejects forged ids, stages and reasons without writing", async () => {
    const id = seed();
    signedIn.mockResolvedValue(true);
    const bads: Record<string, string>[] = [{ id: "0", stage: "interview" }, { id: "x", stage: "interview" }, { id: "999", stage: "interview" }, { id: String(id), stage: "deleted" }, { id: String(id), stage: "closed", closedReason: "toString" }];
    for (const bad of bads) {
      await expect(actions.changeJobStage(form(bad))).rejects.toThrow(/Unknown/);
    }
    expect(read(id).stage).toBe("applied");
  });

  it("ignores a closed reason when the new stage is not Closed", async () => {
    const id = seed();
    signedIn.mockResolvedValue(true);
    await actions.changeJobStage(form({ id: String(id), stage: "offer", closedReason: "rejected" }));
    expect(read(id).stage).toBe("offer");
    expect(read(id).notes ?? "").not.toContain("Closed reason");
  });
});

describe("setReplyDate", () => {
  let jobsFile: string;
  let pipeline: typeof import("@/lib/jobs/pipeline");
  const withDb = <T,>(fn: (db: ReturnType<typeof pipeline.openPipeline>) => T): T => {
    const db = pipeline.openPipeline(jobsFile);
    try {
      return fn(db);
    } finally {
      db.close();
    }
  };
  const base = { title: "Product Designer", company: "Acme", employerDomain: "acme.test", postingUrl: "https://acme.test/jobs/1", source: "manual" } as const;
  const read = (id: number) => withDb((db) => db.list().find((j) => j.id === id)!);

  beforeEach(async () => {
    jobsFile = path.join(await mkdtemp(path.join(tmpdir(), "reply-actions-")), "jobs.sqlite");
    vi.doMock("@/lib/jobs/pipeline", async () => {
      const real = await vi.importActual<typeof import("@/lib/jobs/pipeline")>("@/lib/jobs/pipeline");
      return { ...real, openPipeline: () => real.openPipeline(jobsFile) };
    });
    vi.resetModules();
    actions = await import("./actions");
    pipeline = await vi.importActual<typeof import("@/lib/jobs/pipeline")>("@/lib/jobs/pipeline");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-03T17:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("refuses when not signed in and writes nothing", async () => {
    const { id } = withDb((db) => db.add({ ...base, stage: "closed", appliedOn: "2026-11-01" }));
    signedIn.mockResolvedValue(false);
    await expect(actions.setReplyDate(form({ id: String(id), repliedOn: "2026-11-10" }))).rejects.toThrow("Not authorized.");
    expect(read(id).repliedOn).toBeUndefined();
  });

  it("saves a reply date on a closed job, keeps it closed, and removes it again", async () => {
    const { id } = withDb((db) => db.add({ ...base, stage: "closed", appliedOn: "2026-11-01", notes: "Closed reason: Rejected" }));
    signedIn.mockResolvedValue(true);
    expect(await actions.setReplyDate(form({ id: String(id), repliedOn: "2026-11-10" }))).toEqual({ repliedOn: "2026-11-10" });
    expect(read(id)).toMatchObject({ stage: "closed", repliedOn: "2026-11-10", notes: "Closed reason: Rejected" });
    expect(await actions.setReplyDate(form({ id: String(id), repliedOn: "" }))).toEqual({ repliedOn: null });
    expect(read(id).repliedOn).toBeUndefined();
  });

  it("rejects a date in the future, before the application, or not a real day", async () => {
    const { id } = withDb((db) => db.add({ ...base, stage: "closed", appliedOn: "2026-11-01" }));
    signedIn.mockResolvedValue(true);
    await expect(actions.setReplyDate(form({ id: String(id), repliedOn: "2026-12-04" }))).rejects.toThrow("future");
    await expect(actions.setReplyDate(form({ id: String(id), repliedOn: "2026-10-31" }))).rejects.toThrow("before you applied");
    await expect(actions.setReplyDate(form({ id: String(id), repliedOn: "2026-02-30" }))).rejects.toThrow("Unknown date.");
    await expect(actions.setReplyDate(form({ id: String(id), repliedOn: "Nov 10" }))).rejects.toThrow("Unknown date.");
    expect(read(id).repliedOn).toBeUndefined();
    // The edges are allowed: the day you applied, and today.
    expect(await actions.setReplyDate(form({ id: String(id), repliedOn: "2026-11-01" }))).toEqual({ repliedOn: "2026-11-01" });
    expect(await actions.setReplyDate(form({ id: String(id), repliedOn: "2026-12-03" }))).toEqual({ repliedOn: "2026-12-03" });
  });

  it("rejects an unknown job and a job that was never applied to", async () => {
    const { id } = withDb((db) => db.add({ ...base, stage: "saved" }));
    signedIn.mockResolvedValue(true);
    await expect(actions.setReplyDate(form({ id: "9999", repliedOn: "2026-11-10" }))).rejects.toThrow("Unknown job.");
    await expect(actions.setReplyDate(form({ id: "-1", repliedOn: "2026-11-10" }))).rejects.toThrow("Unknown job.");
    await expect(actions.setReplyDate(form({ id: String(id), repliedOn: "2026-11-10" }))).rejects.toThrow("not applied to");
    expect(read(id).repliedOn).toBeUndefined();
  });
});
