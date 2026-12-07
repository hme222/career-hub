import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadWithFallback, readLastGood, saveLastGood } from "./last-good";

const dir = () => mkdtemp(path.join(tmpdir(), "last-good-"));
const NOW = "2026-12-07T17:00:00.000Z";

describe("last good copy", () => {
  it("round-trips what was saved, with when it was saved", async () => {
    const d = await dir();
    await saveLastGood("job-mail", [{ id: "a" }], d, NOW);
    expect(await readLastGood("job-mail", d)).toEqual({ savedAt: NOW, data: [{ id: "a" }] });
  });
  it("returns null when nothing was saved", async () => {
    expect(await readLastGood("job-mail", await dir())).toBeNull();
  });
  it("rejects a key that could leave the folder", async () => {
    await expect(saveLastGood("../x", [], await dir(), NOW)).rejects.toThrow();
  });
  it("a fresh answer is returned as fresh and saved", async () => {
    const d = await dir();
    const r = await loadWithFallback("job-mail", async () => [1, 2], { dir: d, now: NOW });
    expect(r).toEqual({ data: [1, 2] });
    expect((await readLastGood("job-mail", d))?.data).toEqual([1, 2]);
  });
  it("when the source fails, the last good copy comes back marked stale, with the reason", async () => {
    const d = await dir();
    await saveLastGood("job-mail", [1, 2], d, NOW);
    const r = await loadWithFallback("job-mail", async () => { throw new Error("Gmail list did not answer within 10 seconds"); }, { dir: d, now: "2026-12-07T18:00:00.000Z" });
    expect(r).toEqual({ data: [1, 2], staleAt: NOW, staleReason: "Gmail list did not answer within 10 seconds" });
  });
  it("with no saved copy, the failure is reported as an error", async () => {
    const r = await loadWithFallback("job-mail", async () => { throw new Error("boom"); }, { dir: await dir(), now: NOW });
    expect(r).toEqual({ error: "boom", reauth: false });
  });
  it("a sign-in problem is never papered over with old data", async () => {
    class Reauth extends Error {}
    const d = await dir();
    await saveLastGood("job-mail", [1], d, NOW);
    const r = await loadWithFallback("job-mail", async () => { throw new Reauth("expired"); }, { dir: d, now: NOW, isReauth: (e) => e instanceof Reauth });
    expect(r).toEqual({ error: "expired", reauth: true });
  });
});
