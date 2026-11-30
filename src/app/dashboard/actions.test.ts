import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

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
