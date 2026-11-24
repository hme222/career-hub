import type { PipelineStage } from "./types";

/**
 * Follow-up and staleness rules for the job pipeline. Pure data and functions: no database
 * imports, so hosted code can use them without pulling in the local SQLite file.
 */

/** Follow up this many days after applying, and call an application stale after this many quiet days (thresholds from ai-job-search's /outcome, see NOTICE). */
export const FOLLOW_UP_DAYS = 10;
export const STALE_DAYS = 60;
/** Open applications: only these stages can go stale. */
export const STALE_STAGES: readonly PipelineStage[] = ["applied", "replied", "interview"];

const DAY_MS = 86_400_000;

export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from `today` to the follow-up date (negative when overdue); null when no follow-up is set. Both are ISO dates (YYYY-MM-DD). */
export function daysUntilFollowUp(item: { nextFollowUp?: string | null }, today: string): number | null {
  if (!item.nextFollowUp) return null;
  return Math.round((Date.parse(`${item.nextFollowUp}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS);
}

/** An open application (applied, replied, interview) with no change for `days` days, judged on the date part of `updatedAt`. */
export function isStale(item: { stage: PipelineStage; updatedAt: string }, today: string, days: number = STALE_DAYS): boolean {
  return STALE_STAGES.includes(item.stage) && item.updatedAt.slice(0, 10) <= addDays(today, -days);
}
