import { describe, expect, it } from "vitest";
import { siteStats } from "./site-stats";

describe("siteStats", () => {
  const jobs = [
    { appliedOn: "2026-03-20" },
    { appliedOn: "2026-10-30" },
    { appliedOn: "2026-11-10" },
    { appliedOn: "2025-12-01" },
    { appliedOn: undefined },
  ];

  it("counts this year and the last 30 days, ignoring jobs with no apply date", () => {
    expect(siteStats(jobs, "2026-11-16")).toEqual({ asOf: "2026-11-16", year: 2026, applicationsThisYear: 3, applicationsLast30Days: 2 });
  });

  it("exports only numbers and one date, never anything from a job", () => {
    const out = siteStats(
      [{ appliedOn: "2026-11-01", company: "Secret Corp", title: "Hidden Role", notes: "rejected" } as never],
      "2026-11-16",
    );
    expect(Object.keys(out).toSorted()).toEqual(["applicationsLast30Days", "applicationsThisYear", "asOf", "year"]);
    expect(JSON.stringify(out)).not.toMatch(/Secret|Hidden|rejected/);
  });
});
