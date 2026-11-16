import type { DayRow, PortfolioStats } from "./vercel";

/**
 * Plain-English reading of the portfolio numbers for a job search: who is
 * arriving, how deep they go, and whether visits rise around the days you
 * apply. Descriptive only: a rise after an application is a coincidence in
 * time, not proof that someone checked you out.
 */

export type Channel = "Direct" | "Search" | "LinkedIn" | "Social" | "Email and other";

export function channelOf(host: string): Channel {
  const h = host.toLowerCase();
  if (h === "direct" || h === "") return "Direct";
  if (/(^|\.)(google|bing|duckduckgo|yahoo|ecosia|brave)\./.test(h)) return "Search";
  if (/(^|\.)(linkedin\.com|lnkd\.in)$/.test(h)) return "LinkedIn";
  if (/(^|\.)(twitter\.com|x\.com|t\.co|facebook\.com|instagram\.com|threads\.net|reddit\.com|bsky\.app|medium\.com)$/.test(h)) return "Social";
  return "Email and other";
}

export function channels(referrers: PortfolioStats["topReferrers"]): { channel: Channel; pageviews: number }[] {
  const out = new Map<Channel, number>();
  for (const r of referrers) out.set(channelOf(r.label), (out.get(channelOf(r.label)) ?? 0) + r.pageviews);
  return [...out.entries()].map(([channel, pageviews]) => ({ channel, pageviews })).toSorted((a, b) => b.pageviews - a.pageviews);
}

const sum = (rows: DayRow[], key: "pageviews" | "visitors") => rows.reduce((a, r) => a + r[key], 0);

/** This 30-day window against the 30 days before it, when this Mac has saved enough history. */
export function periodChange(history: DayRow[], today: string): { visitors: number | null; pageviews: number | null; daysSaved: number } {
  const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const curFrom = addDays(today, -29);
  const prevFrom = addDays(today, -59);
  const prev = history.filter((r) => r.day >= prevFrom && r.day < curFrom);
  const cur = history.filter((r) => r.day >= curFrom);
  if (prev.length < 20) return { visitors: null, pageviews: null, daysSaved: history.length };
  const pct = (a: number, b: number) => (b === 0 ? null : Math.round(((a - b) / b) * 100));
  return { visitors: pct(sum(cur, "visitors"), sum(prev, "visitors")), pageviews: pct(sum(cur, "pageviews"), sum(prev, "pageviews")), daysSaved: history.length };
}

/** Views on tagged links such as /r/brigit, one row per application. */
export function byApplication(paths: PortfolioStats["paths"]): { label: string; pageviews: number }[] {
  return paths
    .filter((p) => /^\/r\/[^/]+\/?$/.test(p.label))
    .map((p) => ({ label: p.label.replace(/^\/r\//, "").replace(/\/$/, ""), pageviews: p.pageviews }))
    .toSorted((a, b) => b.pageviews - a.pageviews);
}

export function caseStudyShare(paths: PortfolioStats["paths"], pageviews: number): number {
  if (!pageviews) return 0;
  const cs = paths.filter((p) => p.label.startsWith("/case-study")).reduce((a, p) => a + p.pageviews, 0);
  return cs / pageviews;
}

/** Views in the 3 days from each application date, against a typical 3 days. Biggest bump only. */
export function applicationBump(daily: DayRow[], appliedOn: string[]): { date: string; views: number; typical: number } | null {
  if (daily.length < 14) return null;
  const typical = (sum(daily, "pageviews") / daily.length) * 3;
  let best: { date: string; views: number; typical: number } | null = null;
  for (const d of new Set(appliedOn)) {
    const end = new Date(Date.parse(`${d}T00:00:00Z`) + 2 * 86_400_000).toISOString().slice(0, 10);
    const views = daily.filter((r) => r.day >= d && r.day <= end).reduce((a, r) => a + r.pageviews, 0);
    if (views >= 10 && views >= typical * 1.5 && (!best || views / typical > best.views / best.typical)) best = { date: d, views, typical: Math.round(typical) };
  }
  return best;
}

export function insights(stats: PortfolioStats, appliedOn: string[], today: string): string[] {
  const out: string[] = [];
  const ch = channels(stats.topReferrers);
  const total = ch.reduce((a, c) => a + c.pageviews, 0) || stats.pageviews;
  const direct = ch.find((c) => c.channel === "Direct")?.pageviews ?? 0;
  if (total && direct / total >= 0.8) {
    out.push(`${Math.round((direct / total) * 100)}% of views arrive with no referrer. That is normal for links in applications and emails, but it means you cannot tell which application brought someone. Give each application its own link, like hillaryesposito.com/r/brigit. Vercel's free plan cannot read ?utm tags, so a short path works instead, and it needs a one-line rewrite on the portfolio site (see the panel below).`);
  }
  const share = caseStudyShare(stats.paths, stats.pageviews);
  if (stats.pageviews >= 30) {
    out.push(
      share < 0.15
        ? `Only ${Math.round(share * 100)}% of views reach a case study. Most visitors stop at the home page, and the case studies are where a hiring manager decides. Make the best case study the first thing on the home page.`
        : `${Math.round(share * 100)}% of views reach a case study, so visitors are going past the home page.`,
    );
  }
  const change = periodChange(stats.history, today);
  if (change.visitors !== null) {
    out.push(`Visitors are ${change.visitors >= 0 ? "up" : "down"} ${Math.abs(change.visitors)}% on the previous 30 days.`);
  } else {
    out.push(`No month-over-month comparison yet: this Mac has ${change.daysSaved} day${change.daysSaved === 1 ? "" : "s"} of saved history. Vercel's free plan only returns 31 days, so the dashboard saves each day as it reads it.`);
  }
  const bump = applicationBump(stats.daily, appliedOn);
  if (bump) out.push(`Views were ${bump.views} in the 3 days from ${bump.date}, when you applied, against about ${bump.typical} for a typical 3 days. That is timing only, not proof anyone clicked through from an application.`);
  const us = stats.countries.find((c) => c.label === "US");
  const visitors = stats.countries.reduce((a, c) => a + c.visitors, 0);
  if (us && visitors) out.push(`${Math.round((us.visitors / visitors) * 100)}% of visitors are in the US.`);
  return out;
}
