import { describe, expect, it } from "vitest";
import { attributionLine, freshness, visitShare } from "./audience";

describe("visitShare", () => {
  it("is null under 10 visits: a percentage of a handful says nothing", () => {
    expect(visitShare(1, 1)).toBeNull();
    expect(visitShare(5, 9)).toBeNull();
    expect(visitShare(0, 0)).toBeNull();
  });
  it("is the share once there are 10 or more", () => {
    expect(visitShare(5, 20)).toBe(0.25);
    expect(visitShare(10, 10)).toBe(1);
  });
});

describe("freshness", () => {
  // today 2026-12-07
  const rows = freshness(
    [
      { name: "Vercel traffic", date: "2026-12-07", maxAgeDays: 2 },
      { name: "Google Analytics report", date: "2026-12-04", maxAgeDays: 35 },
      { name: "LinkedIn analytics email", date: "2026-11-30T11:21:00Z", maxAgeDays: 45 },
    ],
    "2026-12-07",
  );
  it("counts whole days from the date part only", () => {
    expect(rows.map((r) => r.ageDays)).toEqual([0, 3, 7]);
  });
  it("words the age and says nothing is wrong when it is fresh", () => {
    expect(rows[0]).toMatchObject({ text: "Vercel traffic: today", stale: false });
    expect(rows[1]).toMatchObject({ text: "Google Analytics report: 3 days old", stale: false });
  });
  it("flags a source past its own limit, using that source's limit", () => {
    // GA reports come about monthly, so 48 days is late; the same age would be fine for none of the others' limits.
    const late = freshness([{ name: "Google Analytics report", date: "2026-10-20", maxAgeDays: 35 }], "2026-12-07")[0];
    expect(late).toMatchObject({ ageDays: 48, stale: true, text: "Google Analytics report: 48 days old, older than expected" });
    const vercel = freshness([{ name: "Vercel traffic", date: "2026-12-04", maxAgeDays: 2 }], "2026-12-07")[0];
    expect(vercel.stale).toBe(true);
  });
  it("says there is no data, instead of an age, when there is no date", () => {
    expect(freshness([{ name: "LinkedIn analytics email", date: undefined, maxAgeDays: 45 }], "2026-12-07")[0]).toEqual({ name: "LinkedIn analytics email", ageDays: null, stale: false, text: "LinkedIn analytics email: no data yet" });
  });
  it("uses the singular for one day", () => {
    expect(freshness([{ name: "X", date: "2026-12-06", maxAgeDays: 5 }], "2026-12-07")[0].text).toBe("X: 1 day old");
  });
});

describe("attributionLine", () => {
  const paths = [
    { label: "/", pageviews: 129 },
    { label: "/r/test", pageviews: 1 },
    { label: "/r/brigit/", pageviews: 3 },
    { label: "/case-study/msk", pageviews: 20 },
  ];
  it("counts only /r/<name> views and says how many of the total", () => {
    // 1 + 3 = 4 of 153 page views
    expect(attributionLine(paths, 153)).toBe("4 of 153 page views can be tied to an application (via /r/ links).");
  });
  it("says none can be when there are no /r/ links", () => {
    expect(attributionLine([{ label: "/", pageviews: 10 }], 10)).toBe("None of the 10 page views can be tied to an application. Give each application its own /r/company link.");
  });
  it("says nothing when there are no page views at all", () => {
    expect(attributionLine([], 0)).toBeNull();
  });
});
