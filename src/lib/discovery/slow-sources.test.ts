import { afterEach, describe, expect, it, vi } from "vitest";

// No cache files are read or written by these tests.
vi.mock("node:fs/promises", () => ({
  readFile: vi.fn(async () => {
    throw new Error("no cache");
  }),
  writeFile: vi.fn(async () => {}),
  mkdir: vi.fn(async () => {}),
  chmod: vi.fn(async () => {}),
}));

const { getBoardListings } = await import("./board");
const { getPostings } = await import("./postings");

/** A request that only ends when its time limit aborts it, like a stalled socket. */
const hang = (_url: unknown, init?: RequestInit) =>
  new Promise<Response>((_, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
  });

afterEach(() => vi.unstubAllGlobals());

describe("slow job sources do not hold the dashboard", () => {
  it("the UX Jobs board answers with what it has once the wait is over", async () => {
    vi.stubGlobal("fetch", vi.fn(hang));
    const start = Date.now();
    const r = await getBoardListings(new Date(), { waitMs: 50 });
    expect(Date.now() - start).toBeLessThan(2000);
    expect(r.listings).toEqual([]);
  });
  it("posting reads stop at the time budget, even with a read still under way", async () => {
    vi.stubGlobal("fetch", vi.fn(hang));
    const start = Date.now();
    const r = await getPostings(["https://boards.greenhouse.io/acme/jobs/12345"], { budgetMs: 50 });
    expect(Date.now() - start).toBeLessThan(2000);
    expect(r.size).toBe(0);
  });
});
