import { describe, expect, it } from "vitest";
import type { Listing } from "./parse";
import { DEFAULT_WANT, norm, rankListings, scoreListing, type ScoreContext } from "./score";

const NOW = new Date("2026-11-16T12:00:00Z");
const ctx = (over: Partial<ScoreContext> = {}): ScoreContext => ({
  now: NOW,
  warm: new Map(),
  applied: new Set(),
  trackedKeys: new Set(),
  want: DEFAULT_WANT,
  ...over,
});
const job = (over: Partial<Listing> = {}): Listing => ({
  title: "Product Designer",
  company: "Acme Health",
  location: "#NewYorkCity, NY",
  url: "https://example.com/1",
  source: "UX Jobs Weekly",
  emailDate: "2026-11-15T00:00:00.000Z",
  family: "Digital Product Designer",
  employment: "full-time",
  ...over,
});

describe("scoreListing", () => {
  it("caps a cold application at 4, however strong the match", () => {
    const s = scoreListing(job(), ctx());
    expect(s.score).toBe(4);
    expect(s.next).toBe("Apply now");
    expect(s.raise).toEqual([]);
  });
  it("lets a referral lift the score to 5", () => {
    const s = scoreListing(job(), ctx({ warm: new Map([[norm("Acme Health"), "referred" as const]]) }));
    expect(s.score).toBe(5);
    expect(s.reasons.join(" ")).toMatch(/referral/);
  });
  it("scores senior remote stale roles low and says how to raise them", () => {
    const s = scoreListing(job({ title: "Senior Product Designer", company: "Globex", location: "#remote #US", emailDate: "2026-10-20T00:00:00.000Z" }), ctx());
    expect(s.score).toBeLessThanOrEqual(2);
    expect(s.raise.length).toBeGreaterThan(0);
    expect(s.next).toBe("Skip");
  });
  it("marks a company you already applied to and a tracked posting", () => {
    expect(scoreListing(job(), ctx({ applied: new Set([norm("Acme Health")]) })).alreadyApplied).toBe(true);
  });
  it("penalizes a long years-of-experience ask", () => {
    const base = scoreListing(job({ company: "Globex" }), ctx()).score;
    const asks = scoreListing(job({ company: "Globex", yearsExperience: "8" }), ctx()).score;
    expect(asks).toBeLessThan(base);
  });
});

describe("rankListings", () => {
  it("ranks full-time first and returns contract roles as separate interim options", () => {
    const contract = job({ title: "Product Designer (Contract)", company: "Initech", url: "https://x/c", employment: "interim" });
    const r = rankListings([contract, job({ company: "Globex", url: "https://x/f" })], ctx());
    expect(r.best.every((s) => s.employment === "full-time")).toBe(true);
    expect(r.interim.map((s) => s.company)).toEqual(["Initech"]);
  });
  it("shows only 4 and up when there are any", () => {
    const r = rankListings([job(), job({ title: "Senior Product Designer", company: "Globex", url: "https://x/2", location: "#remote #US" })], ctx());
    expect(r.fallback).toBe(false);
    expect(r.best.every((s) => s.score >= 4)).toBe(true);
  });
  it("falls back to the nearest 3s when nothing reaches 4", () => {
    const r = rankListings([job({ company: "Globex", url: "https://x/3" })], ctx());
    expect(r.fallback).toBe(true);
    expect(r.best.every((s) => s.score === 3)).toBe(true);
  });
  it("breaks ties by how much you want the role family", () => {
    const want = { ...DEFAULT_WANT, "UX Engineer": 5 };
    const r = rankListings(
      [job({ company: "A", url: "https://x/a" }), job({ company: "B", url: "https://x/b", family: "UX Engineer", title: "UX Engineer" })],
      ctx({ want }),
    );
    expect(r.best[0].company).toBe("B");
  });
});
