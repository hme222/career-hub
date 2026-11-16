import type { PipelineRecord } from "./types";

/**
 * Counts for the public portfolio, and nothing else: how many applications
 * were sent this year and in the last 30 days. No company names, titles,
 * links, notes, outcomes or per-job dates ever leave the pipeline through
 * here. The export is a fixed list of numbers and one date.
 */

export type SiteStats = {
  /** The day the numbers were taken (YYYY-MM-DD). */
  asOf: string;
  year: number;
  applicationsThisYear: number;
  applicationsLast30Days: number;
};

export function siteStats(jobs: Pick<PipelineRecord, "appliedOn">[], today: string): SiteStats {
  const year = Number(today.slice(0, 4));
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - 30 * 86_400_000).toISOString().slice(0, 10);
  const dates = jobs.flatMap((j) => (j.appliedOn ? [j.appliedOn] : []));
  return {
    asOf: today,
    year,
    applicationsThisYear: dates.filter((d) => d.startsWith(String(year))).length,
    applicationsLast30Days: dates.filter((d) => d >= from && d <= today).length,
  };
}
