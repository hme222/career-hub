import { describe, expect, it } from "vitest";
import { listingCheck } from "./listing";

const good =
  "You will join the Design Systems team and report to the Director of Product. Responsibilities include running usability studies, owning the component library, and partnering with engineers every sprint. Salary range: $120,000 to $150,000. " +
  "We value clear writing and measurable outcomes. ".repeat(6);

describe("listingCheck", () => {
  it("says apply for a specific posting with pay and a team", () => {
    const r = listingCheck({ description: good });
    expect(r.verdict).toBe("apply");
    expect(r.signals).toEqual([]);
  });

  it("cautions on evergreen wording alone", () => {
    const r = listingCheck({ description: good + " We are building a talent pool for future opportunities." });
    expect(r.verdict).toBe("apply with caution");
    expect(r.signals.join(" ")).toContain("Evergreen");
  });

  it("says skip when several signals stack", () => {
    const r = listingCheck({ description: "Great opportunity. Always hiring for a talent pool. Apply today." });
    expect(r.verdict).toBe("skip");
    expect(r.signals.length).toBeGreaterThanOrEqual(3);
  });

  it("flags a record that has been open and tracked for 60+ days", () => {
    const r = listingCheck({ description: good, createdAt: "2026-08-01", today: "2026-11-03" });
    expect(r.signals.join(" ")).toContain("Tracked for 94 days");
  });

  it("refuses to judge an empty posting", () => {
    expect(listingCheck({ description: "  " }).verdict).toBe("skip");
  });

  it("always reminds the owner to read the real posting", () => {
    expect(listingCheck({ description: good }).note).toContain("employer's own site");
  });
});
