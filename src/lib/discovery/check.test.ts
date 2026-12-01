import { describe, expect, it } from "vitest";
import { assessPosting, payRange } from "./check";
import { decide } from "./decide";
import type { ScoreContext } from "./score";

const ctx = (): ScoreContext => ({ now: new Date("2026-11-17T12:00:00Z"), warm: new Map(), applied: new Set(), trackedKeys: new Set(), postings: new Map() });

const GOOD = `Junior UX Researcher at Bask Health. Remote, United States. Full time. $70,000 - $90,000.
We are a telehealth platform for patients and clinical providers. You will plan usability testing, run user interviews, take notes, and prepare research summaries
with product designers using Figma prototypes. 0 to 2 years of UX research experience. Portfolio or independent research projects are welcome. Accessibility matters here.
Responsibilities include interview guides, synthesis, and working with product managers on patient onboarding and clinical workflows. Apply by sharing your portfolio.`;

const BAD = `Staff Product Designer, Contract. New York office. 10+ years of product design experience required. Native iOS and Android design with Swift knowledge.
Motion design in After Effects and Rive. 30% travel. Security clearance required. You will lead a team of designers across the company. Responsibilities include design leadership.`.repeat(2);

describe("payRange", () => {
  it("reads common salary formats", () => {
    expect(payRange("Pay: $120,000 - $160,000 a year")).toBe("$120,000 to $160,000");
    expect(payRange("Salary $90K to $110K")).toBe("$90,000 to $110,000");
    expect(payRange("5 years of experience, $1 to $3")).toBeNull();
  });
});

describe("assessPosting", () => {
  it("says apply for an entry-level healthcare research role that matches", () => {
    const a = assessPosting({ title: "Junior UX Researcher", company: "Bask Health", text: GOOD }, ctx(), "2026-11-17");
    expect(a.verdict).toBe("Apply now");
    expect(a.fit.score).toBeGreaterThanOrEqual(4);
    expect(a.knockouts.find((k) => k.item === "Pay")?.posting).toBe("$70,000 to $90,000");
    expect(a.knockouts.find((k) => k.item === "Years of experience")?.status).toBe("ok");
    expect(a.matched).toContain("usability testing");
  });

  it("says skip, and names the blockers, for a senior contract role", () => {
    const a = assessPosting({ title: "Staff Product Designer", company: "Bigco", text: BAD }, ctx(), "2026-11-17");
    expect(a.verdict).toBe("Skip");
    expect(a.knockouts.find((k) => k.item === "Work type")?.status).toBe("block");
    expect(a.knockouts.find((k) => k.item === "Years of experience")?.status).toBe("block");
    expect(a.knockouts.map((k) => k.item)).toEqual(expect.arrayContaining(["Travel", "Clearance or citizenship"]));
    expect(a.gaps.join(" ")).toMatch(/iOS or Android/);
  });

  it("flags a role that is not one of the three targets", () => {
    const a = assessPosting({ title: "Data Scientist", company: "X", text: GOOD }, ctx(), "2026-11-17");
    expect(a.notTargetRole).toBe(true);
  });

  it("notices a company she has already applied to", () => {
    const c = ctx();
    c.applied = new Set(["baskhealth"]);
    const a = assessPosting({ title: "Junior UX Researcher", company: "Bask Health", text: GOOD }, c, "2026-11-17");
    expect(a.alreadyTracked).toBe(true);
    expect(a.verdict).toBe("Already applied");
  });

  it("gives the same call as the dashboard for the same scores", () => {
    const a = assessPosting({ title: "Junior UX Researcher", company: "Bask Health", text: GOOD }, ctx(), "2026-11-17");
    expect(a.verdict).toBe(decide({ fit: a.fit.score, reply: a.reply.score, alreadyApplied: false, yearsAsked: 2 }));
  });
});
