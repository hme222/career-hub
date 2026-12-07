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

const { WATCHLIST, boardAddress, getCompanyListings } = await import("./companies");

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

afterEach(() => vi.unstubAllGlobals());

describe("watched company boards", () => {
  it("every watched company has one board address at a fixed host", () => {
    const hosts = new Set(WATCHLIST.map((w) => new URL(boardAddress(w) ?? "https://bad.example").hostname));
    expect([...hosts].toSorted()).toEqual(["api.ashbyhq.com", "boards-api.greenhouse.io"]);
    expect(new Set(WATCHLIST.map((w) => `${w.ats}:${w.board}`)).size).toBe(WATCHLIST.length);
  });

  it("asks each board for the pay it states", () => {
    expect(boardAddress({ company: "X", ats: "greenhouse", board: "x" })).toBe("https://boards-api.greenhouse.io/v1/boards/x/jobs?pay_transparency=true");
    expect(boardAddress({ company: "X", ats: "ashby", board: "x" })).toBe("https://api.ashbyhq.com/posting-api/job-board/x?includeCompensation=true");
  });

  it("refuses a board name that could change the address", () => {
    expect(boardAddress({ company: "X", ats: "greenhouse", board: "a/../b" })).toBeNull();
    expect(boardAddress({ company: "X", ats: "ashby", board: "a?x=1" })).toBeNull();
  });

  it("reads each board once, keeps matching roles and counts the boards that failed", async () => {
    const fetchMock = vi.fn(async (...args: [URL | string, RequestInit?]) => {
      const u = String(args[0]);
      if (u === "https://boards-api.greenhouse.io/v1/boards/acme/jobs?pay_transparency=true") return json({ jobs: [{ id: 123456, title: "Product Designer", location: { name: "New York, NY" }, first_published: "2026-12-01T00:00:00Z" }] });
      if (u === "https://api.ashbyhq.com/posting-api/job-board/globex?includeCompensation=true") return new Response("nope", { status: 500 });
      throw new Error(`unexpected address ${u}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    const r = await getCompanyListings(new Date("2026-12-04T12:00:00Z"), {
      pauseMs: 0,
      watchlist: [
        { company: "Acme", ats: "greenhouse", board: "acme" },
        { company: "Globex", ats: "ashby", board: "globex" },
        { company: "Bad", ats: "ashby", board: "../x" },
      ],
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.every(([, init]) => init?.redirect === "error")).toBe(true);
    expect(r.listings.map((l) => [l.company, l.title, l.url])).toEqual([["Acme", "Product Designer", "https://job-boards.greenhouse.io/acme/jobs/123456"]]);
    expect(r.failed).toBe(2);
  });

  it("answers with nothing once the wait is over when the boards are slow", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((_u: unknown, init?: RequestInit) => new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal?.reason)))),
    );
    const start = Date.now();
    const r = await getCompanyListings(new Date(), { waitMs: 50, pauseMs: 0, watchlist: [{ company: "Acme", ats: "greenhouse", board: "acme" }] });
    expect(Date.now() - start).toBeLessThan(2000);
    expect(r.listings).toEqual([]);
  });
});
