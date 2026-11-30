import { mkdtemp, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { dismissThread, loadDismissed, undoDismiss } from "./dismissed";

const tmp = async () => path.join(await mkdtemp(path.join(os.tmpdir(), "dismissed-")), "dismissed-mail.json");

describe("done store", () => {
  it("saves, undoes and keeps the file private", async () => {
    const f = await tmp();
    await dismissThread("18c2a9f0b1d2e3f4", "2026-11-29T08:00:00.000Z", new Date("2026-11-30T12:00:00Z"), f);
    expect(await loadDismissed(f)).toEqual({ "18c2a9f0b1d2e3f4": "2026-11-29T08:00:00.000Z" });
    expect(((await stat(f)).mode & 0o777).toString(8)).toBe("600");
    await undoDismiss("18c2a9f0b1d2e3f4", f);
    expect(await loadDismissed(f)).toEqual({});
  });
  it("treats a missing, empty or corrupt file as no dismissals", async () => {
    const f = await tmp();
    expect(await loadDismissed(f)).toEqual({});
    await writeFile(f, "");
    expect(await loadDismissed(f)).toEqual({});
    await writeFile(f, "{not json");
    expect(await loadDismissed(f)).toEqual({});
    await writeFile(f, '["x"]');
    expect(await loadDismissed(f)).toEqual({});
    await writeFile(f, '{"../x":"2026-11-30T00:00:00.000Z","abcdef12":"soon"}');
    expect(await loadDismissed(f)).toEqual({});
  });
  it("records the message you saw, never a time later than now", async () => {
    const f = await tmp();
    await dismissThread("abcdef12", "2027-06-01T00:00:00.000Z", new Date("2026-11-30T12:00:00Z"), f);
    expect(await loadDismissed(f)).toEqual({ abcdef12: "2026-11-30T12:00:00.000Z" });
    await expect(dismissThread("abcdef12", "yesterday", new Date(), f)).rejects.toThrow("Unknown email.");
  });
  it("rejects a thread id that is not Gmail's", async () => {
    await expect(dismissThread("../etc", "2026-11-29T08:00:00.000Z", new Date(), await tmp())).rejects.toThrow("Unknown email.");
    await expect(undoDismiss("../etc", await tmp())).rejects.toThrow("Unknown email.");
  });
});
