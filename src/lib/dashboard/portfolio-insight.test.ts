import { describe, expect, it } from "vitest";
import { applicationBump, byApplication, caseStudyShare, channelOf, channels, insights, periodChange } from "./portfolio-insight";
import type { DayRow, PortfolioStats } from "./vercel";

const days = (start: string, n: number, pv: (i: number) => number): DayRow[] =>
  Array.from({ length: n }, (_, i) => ({ day: new Date(Date.parse(`${start}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10), pageviews: pv(i), visitors: Math.ceil(pv(i) / 2) }));

describe("channels", () => {
  it("groups referrers", () => {
    expect(channelOf("www.google.com")).toBe("Search");
    expect(channelOf("linkedin.com")).toBe("LinkedIn");
    expect(channelOf("Direct")).toBe("Direct");
    expect(channelOf("mail.example.com")).toBe("Email and other");
    expect(channels([{ label: "Direct", pageviews: 5 }, { label: "google.com", pageviews: 2 }, { label: "bing.com", pageviews: 1 }])[1]).toEqual({ channel: "Search", pageviews: 3 });
  });
});

describe("periodChange", () => {
  it("says nothing until a previous 30 days is saved", () => {
    expect(periodChange(days("2026-10-17", 31, () => 4), "2026-11-16").visitors).toBeNull();
  });
  it("compares this 30 days with the last", () => {
    const h = [...days("2026-09-18", 30, () => 2), ...days("2026-10-18", 30, () => 4)];
    expect(periodChange(h, "2026-11-16").visitors).toBe(100);
  });
});

describe("caseStudyShare", () => {
  it("counts views on case-study paths", () => {
    expect(caseStudyShare([{ label: "/", pageviews: 90 }, { label: "/case-study/msk", pageviews: 10 }], 100)).toBeCloseTo(0.1);
  });
});

describe("applicationBump", () => {
  it("finds a rise around an application date, and ignores a flat month", () => {
    const flat = days("2026-10-17", 31, () => 5);
    expect(applicationBump(flat, ["2026-11-03"])).toBeNull();
    const bumpy = flat.map((r) => (r.day >= "2026-11-03" && r.day <= "2026-11-05" ? { ...r, pageviews: 20 } : r));
    expect(applicationBump(bumpy, ["2026-11-03"])?.views).toBe(60);
  });
});

describe("insights", () => {
  it("warns about untraceable direct traffic and shallow depth", () => {
    const stats: PortfolioStats = {
      pageviews: 100, visitors: 60, daily: days("2026-10-17", 31, () => 3), history: days("2026-10-17", 31, () => 3),
      topRoutes: [], paths: [{ label: "/", pageviews: 95 }, { label: "/case-study/msk", pageviews: 5 }],
      topReferrers: [{ label: "Direct", pageviews: 90 }, { label: "linkedin.com", pageviews: 10 }], countries: [{ label: "US", visitors: 50, pageviews: 80 }],
    };
    const text = insights(stats, [], "2026-11-16").join(" ");
    expect(text).toMatch(/no referrer/);
    expect(text).toMatch(/Only 5% of views reach a case study/);
    expect(text).toMatch(/No month-over-month comparison yet/);
  });
});

describe("byApplication", () => {
  it("lists views on /r/<company> links and ignores other paths", () => {
    expect(byApplication([{ label: "/", pageviews: 50 }, { label: "/r/brigit", pageviews: 4 }, { label: "/r/amazon/", pageviews: 6 }, { label: "/r/a/b", pageviews: 1 }])).toEqual([
      { label: "amazon", pageviews: 6 },
      { label: "brigit", pageviews: 4 },
    ]);
  });
});
