import { describe, expect, it } from "vitest";
import type { Listing } from "./parse";
import { adviceLine, norm, rankListings, scoreListing, type ScoreContext } from "./score";

const NOW = new Date("2026-11-16T12:00:00Z");
const ctx = (over: Partial<ScoreContext> = {}): ScoreContext => ({
  now: NOW,
  warm: new Map(),
  applied: new Set(),
  trackedKeys: new Set(),
  postings: new Map(),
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
  it("breaks ties by how well your background fits", () => {
    const strongPosting = "Junior role, 1 year of experience. Figma prototyping, usability testing, user interviews, accessibility, design systems, healthcare patient workflows.";
    const r = rankListings(
      [job({ company: "A", url: "https://x/a" }), job({ company: "B", url: "https://x/b" })],
      ctx({ postings: new Map([["https://x/b", strongPosting]]) }),
    );
    const [a, b] = ["A", "B"].map((c) => r.all.find((s) => s.company === c)!);
    expect(b.fit).toBeGreaterThan(a.fit);
    expect(r.best[0].company).toBe("B");
  });
});

describe("health setting", () => {
  const posting = "We build telehealth tools for patients and clinical teams. You will design patient intake and clinical workflows with our medical staff.";
  it("is read from the posting text when the company and title do not say it", () => {
    const plain = job({ company: "Globex", url: "https://x/h" });
    const withText = scoreListing(plain, ctx({ postings: new Map([["https://x/h", posting]]) }));
    expect(withText.reasons.join(" ")).toMatch(/Health setting/);
    const without = scoreListing(plain, ctx());
    expect(without.reasons.join(" ")).not.toMatch(/Health setting/);
  });
  it("is not claimed from one passing mention in the posting", () => {
    const s = scoreListing(job({ company: "Globex", url: "https://x/i" }), ctx({ postings: new Map([["https://x/i", "Benefits include health insurance."]]) }));
    expect(s.reasons.join(" ")).not.toMatch(/Health setting/);
  });
  it("still comes from the company or title", () => {
    expect(scoreListing(job({ company: "Acme Health" }), ctx()).reasons.join(" ")).toMatch(/Health setting/);
  });
});

describe("next step uses the shared decision", () => {
  it("never says Skip for a good fit with a low reply chance", () => {
    const strong = "Junior role. Figma prototyping, usability testing, user interviews, accessibility, design systems, workflow design. You will join our team and report to the design lead. Pay range $90,000 to $110,000.";
    const s = scoreListing(
      job({ company: "Globex", location: "#remote #US", emailDate: "2026-10-20T00:00:00.000Z", url: "https://x/s" }),
      ctx({ postings: new Map([["https://x/s", strong]]) }),
    );
    expect(s.score).toBeLessThanOrEqual(3);
    expect(s.fit).toBeGreaterThanOrEqual(4);
    expect(s.next).toBe("Find a contact first");
  });
  it("labels a job she applied to as Already applied", () => {
    expect(scoreListing(job(), ctx({ applied: new Set([norm("Acme Health")]) })).next).toBe("Already applied");
  });
});

describe("adviceLine", () => {
  it("shows the concrete step for a cold job that needs a way in, not the fatalistic meaning", () => {
    const s = scoreListing(job({ company: "Globex", url: "https://x/3" }), ctx());
    expect(s.score).toBe(3);
    expect(adviceLine(s)).toBe("A referral or a named contact at Globex would raise this the most.");
    expect(adviceLine(s)).not.toMatch(/Expect silence/);
  });
  it("keeps the plain meaning when the odds are already good", () => {
    const s = scoreListing(job(), ctx());
    expect(s.score).toBe(4);
    expect(adviceLine(s)).toBe("Good odds for a cold application. Apply soon.");
  });
  it("with a contact already, falls back to the next step to raise it", () => {
    const s = scoreListing(job({ company: "Globex", emailDate: "2026-11-05T00:00:00.000Z", url: "https://x/w" }), ctx({ warm: new Map([[norm("Globex"), "contact" as const]]) }));
    expect(s.score).toBeLessThan(4);
    expect(adviceLine(s)).toBe("Apply within a few days of a listing appearing.");
  });
});

describe("fake-listing check: only with the full posting (Check a job)", () => {
  const thin = "Product designer. Figma, prototyping, usability testing, user interviews, accessibility, design systems.";
  it("does not block a dashboard job: the dashboard's fetched text is not the full posting", () => {
    const s = scoreListing(job({ company: "Globex", url: "https://x/g" }), ctx({ postings: new Map([["https://x/g", thin]]) }));
    expect(s.blocked).toBe(false);
  });
  it("blocks the same text when it is the full posting", () => {
    const s = scoreListing(job({ company: "Globex", url: "https://x/g" }), ctx({ postings: new Map([["https://x/g", thin]]), fullPosting: true }));
    expect(s.blocked).toBe(true);
  });
  it("still blocks 5+ years and contract work on the dashboard", () => {
    expect(scoreListing(job({ company: "Globex", yearsExperience: "6" }), ctx()).blocked).toBe(true);
    expect(scoreListing(job({ company: "Globex", employment: "interim" }), ctx()).blocked).toBe(true);
  });
});

describe("blocked jobs say why, and never read as a good cold bet", () => {
  const strong = "Junior role. Figma prototyping, usability testing, user interviews, accessibility, design systems, workflow design. You will join our team and report to the design lead. Pay range $90,000 to $110,000.";
  const blockedJob = () => scoreListing(job({ company: "Acme Health", employment: "interim", url: "https://x/b" }), ctx({ postings: new Map([["https://x/b", strong]]) }));
  it("gives a short reason line and uses it as the advice", () => {
    const s = blockedJob();
    expect(s.score).toBeGreaterThanOrEqual(4);
    expect(s.blocked).toBe(true);
    expect(s.blockReason).toBe("Contract or part-time, and you need a full-time role.");
    expect(adviceLine(s)).toBe(s.blockReason);
    expect(s.meaning).not.toMatch(/Apply soon/);
    expect(s.meaning).not.toMatch(/^Good odds/);
  });
  it("names the years asked", () => {
    // "+" only when the listing or posting said so; the wording is fit.ts's.
    expect(scoreListing(job({ company: "Globex", yearsExperience: "6" }), ctx()).blockReason).toBe("Asks for 6 years in the field, which your resume does not show.");
    expect(scoreListing(job({ company: "Globex", yearsExperience: "6+" }), ctx()).blockReason).toBe("Asks for 6+ years in the field, which your resume does not show.");
    const text = "You bring 7 years or more of product design experience. You will join our team.";
    expect(scoreListing(job({ company: "Globex", url: "https://x/7" }), ctx({ postings: new Map([["https://x/7", text]]) })).blockReason).toBe("Asks for 7+ years in the field, which your resume does not show.");
    expect(scoreListing(job(), ctx()).blockReason).toBeNull();
  });
  it("keeps a blocked job out of the best matches", () => {
    const fiveYears = job({ company: "Acme Health", yearsExperience: "5", url: "https://x/5" });
    const r = rankListings([fiveYears, job({ company: "Initech Health", url: "https://x/ok" })], ctx());
    expect(r.best.map((s) => s.url)).toEqual(["https://x/ok"]);
    expect(r.all.find((s) => s.url === "https://x/5")!.blocked).toBe(true);
  });
});

describe("blocked jobs never vanish", () => {
  it("fallback branch: when no unblocked job reaches 4, blocked 3+ jobs are still returned, with reasons", () => {
    const blocked4 = job({ company: "Acme Health", yearsExperience: "6", url: "https://x/b4" });
    const plain3 = job({ company: "Globex", url: "https://x/p3" });
    const r = rankListings([blocked4, plain3], ctx());
    expect(r.fallback).toBe(true);
    expect(r.best.map((s) => s.url)).toEqual(["https://x/p3"]);
    expect(r.blocked.map((s) => s.url)).toEqual(["https://x/b4"]);
    expect(r.blocked[0].blockReason).toBeTruthy();
  });
  it("normal branch: blocked jobs get their own group, not hidden behind the Next best cap", () => {
    const r = rankListings([job({ url: "https://x/ok" }), job({ company: "Acme Health", yearsExperience: "6", url: "https://x/b" })], ctx());
    expect(r.fallback).toBe(false);
    expect(r.blocked.map((s) => s.url)).toEqual(["https://x/b"]);
    expect(r.nearest.some((s) => s.blocked)).toBe(false);
  });
});
