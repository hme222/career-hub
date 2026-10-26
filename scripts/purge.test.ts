import { mkdir, mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { purgeData } from "./purge";

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "purge-"));
  for (const f of ["profile.json", "profile-facts.json", "jobs.sqlite", "jobs.sqlite-wal", "jobs.sqlite-shm", "audit.log", "other.txt", "google-token.json"]) {
    await writeFile(path.join(dir, f), "x");
  }
});

describe("purgeData", () => {
  it("throws without confirmation and removes nothing", async () => {
    await expect(purgeData({ dir, confirm: false })).rejects.toThrow(/confirm/i);
    expect((await readdir(dir)).length).toBe(8);
  });

  it("removes exactly the profile, facts, job base and audit files", async () => {
    const removed = await purgeData({ dir, confirm: true });
    expect(removed.sort()).toEqual(["audit.log", "jobs.sqlite", "jobs.sqlite-shm", "jobs.sqlite-wal", "profile-facts.json", "profile.json"]);
    expect((await readdir(dir)).sort()).toEqual(["google-token.json", "other.txt"]);
  });

  it("is safe to run twice and on a missing directory", async () => {
    await purgeData({ dir, confirm: true });
    expect(await purgeData({ dir, confirm: true })).toEqual([]);
    expect(await purgeData({ dir: path.join(dir, "nope"), confirm: true })).toEqual([]);
  });

  it("does not follow a directory named like a data file", async () => {
    await mkdir(path.join(dir, "audit.log.d"));
    const removed = await purgeData({ dir, confirm: true });
    expect(removed).not.toContain("audit.log.d");
  });
});
