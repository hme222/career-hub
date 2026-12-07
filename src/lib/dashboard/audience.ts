import { byApplication } from "./portfolio-insight";
import { daysBetween } from "./overview";
import type { PortfolioStats } from "./vercel";

/**
 * Small, tested rules for the "Who is finding you" section. Same course rules as the rest of the dashboard:
 * a figure that cannot be trusted yet is not shown (no percentage of a handful of visits), and a source that has
 * gone quiet is said so in words, with its age.
 */

/** A share of a total, or null when the total is under `min`: 1 of 1 is not "100%". */
export function visitShare(part: number, total: number, min = 10): number | null {
  return total < min ? null : part / total;
}

export type FreshnessInput = { name: string; date: string | null | undefined; maxAgeDays: number };
export type Freshness = { name: string; ageDays: number | null; stale: boolean; text: string };

/** How old each source is, in whole days, and whether that is past what the source normally allows. */
export function freshness(sources: FreshnessInput[], today: string): Freshness[] {
  return sources.map(({ name, date, maxAgeDays }) => {
    if (!date) return { name, ageDays: null, stale: false, text: `${name}: no data yet` };
    const ageDays = Math.max(0, daysBetween(date.slice(0, 10), today));
    const stale = ageDays > maxAgeDays;
    const age = ageDays === 0 ? "today" : ageDays === 1 ? "1 day old" : `${ageDays} days old`;
    return { name, ageDays, stale, text: `${name}: ${age}${stale ? ", older than expected" : ""}` };
  });
}

/** How many page views can be tied to one application (/r/<name> links), said plainly. Null when there are no page views. */
export function attributionLine(paths: PortfolioStats["paths"], pageviews: number): string | null {
  if (pageviews <= 0) return null;
  const tied = byApplication(paths).reduce((n, a) => n + a.pageviews, 0);
  return tied === 0
    ? `None of the ${pageviews} page views can be tied to an application. Give each application its own /r/company link.`
    : `${tied} of ${pageviews} page views can be tied to an application (via /r/ links).`;
}
