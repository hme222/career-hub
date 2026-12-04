import { describe, expect, it } from "vitest";
import { mergeGaReports } from "./ga-history";
import type { GaReport } from "./ga-report";

const report = (id: string, date: string, users = "80"): GaReport => ({ id, date, period: null, metrics: { activeUsers: { value: users, change: null } }, pages: [] });

describe("saved Google Analytics history", () => {
  it("adds new reports to the saved ones, newest first", () => {
    const merged = mergeGaReports([report("a", "2026-10-01T00:00:00.000Z")], [report("b", "2026-12-04T00:00:00.000Z"), report("c", "2026-11-06T00:00:00.000Z")]);
    expect(merged.map((r) => r.id)).toEqual(["b", "c", "a"]);
  });

  it("keeps a report whose email is no longer in Gmail", () => {
    expect(mergeGaReports([report("old", "2026-01-01T00:00:00.000Z")], []).map((r) => r.id)).toEqual(["old"]);
  });

  it("never rewrites a saved report when the same email is read again", () => {
    const merged = mergeGaReports([report("a", "2026-12-04T00:00:00.000Z", "80")], [report("a", "2026-12-04T00:00:00.000Z", "999")]);
    expect(merged).toHaveLength(1);
    expect(merged[0].metrics.activeUsers?.value).toBe("80");
  });

  it("drops entries that are not reports, such as a damaged file row", () => {
    const junk = [null, { id: 1 }, { id: "x", date: "not a date", metrics: {}, pages: [] }] as unknown as GaReport[];
    expect(mergeGaReports(junk, [report("b", "2026-12-04T00:00:00.000Z")]).map((r) => r.id)).toEqual(["b"]);
  });
});
