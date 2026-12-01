import { describe, expect, it } from "vitest";
import { assessPosting, payRange } from "./check";
import { decide } from "./decide";
import { scoreListing } from "./score";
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

  it("gives the same call as the dashboard for a blocked posting (5+ years asked)", () => {
    const text = `Product Designer at Globex. New York, hybrid. Full time. We want 6+ years of product design experience.
You will run usability testing and user interviews, build Figma prototypes, and work on our design system with engineers.
Our team ships accessible workflows for operations staff. You will report to the design manager and work with the product team every day.`.repeat(2);
    const a = assessPosting({ title: "Product Designer", company: "Globex", text, url: "https://x/blocked" }, ctx(), "2026-11-17");
    const listing = { title: "Product Designer", company: "Globex", location: "#NewYorkCity, NY", url: "https://x/blocked", source: "UX Jobs Weekly", emailDate: "2026-11-16T00:00:00.000Z", family: "Digital Product Designer" as const, employment: "full-time" as const };
    const dash = scoreListing(listing, { ...ctx(), postings: new Map([["https://x/blocked", text]]) });
    expect(a.knockouts.find((k) => k.item === "Years of experience")?.status).toBe("block");
    expect(dash.blocked).toBe(true);
    expect(dash.yearsAsked).toBe(6);
    expect(dash.next).toBe(a.verdict);
  });

  it("reads years the same way on both sides: a listing's own years figure is used by /check's scoring too", () => {
    const listing = { title: "Product Designer", company: "Globex", location: "", url: "https://x/y", source: "s", emailDate: "2026-11-16T00:00:00.000Z", family: "Digital Product Designer" as const, employment: "full-time" as const, yearsExperience: "7" };
    expect(scoreListing(listing, ctx()).yearsAsked).toBe(7);
    expect(scoreListing({ ...listing, yearsExperience: undefined }, ctx()).yearsAsked).toBeNull();
  });

  it("never words a fake-looking listing positively", () => {
    const thin = "Junior UX Researcher. Join our talent pool for future opportunities. Usability testing, user interviews, Figma prototyping, accessibility, design systems, journey mapping, 0 to 2 years of UX research experience. Patient and clinical workflows in telehealth.";
    const a = assessPosting({ title: "Junior UX Researcher", company: "Bask Health", text: thin }, ctx(), "2026-11-17");
    expect(a.listing.verdict).toBe("skip");
    const words = [a.headline, a.reply.meaning].join(" ");
    expect(words).not.toMatch(/good odds|worth applying|apply soon|your background fits/i);
    expect(a.reply.meaning).toMatch(/may not be a real opening/);
  });
});
