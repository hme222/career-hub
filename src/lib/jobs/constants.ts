import type { PipelineStage } from "./types";

/**
 * Follow-up and staleness rules for the job pipeline. Pure data and functions: no database
 * imports, so hosted code can use them without pulling in the local SQLite file.
 */

/**
 * Older versions set a follow-up date this many days after Applied without asking. Most applications have no
 * email or named contact to follow up with, so that date was an assumption. It is kept only to recognise those
 * old dates (see isLegacyAutoFollowUp). Applications are called stale after STALE_DAYS quiet days (threshold from ai-job-search's /outcome, see NOTICE).
 */
export const FOLLOW_UP_DAYS = 10;
export const STALE_DAYS = 60;
/** Open applications: only these stages can go stale. */
export const STALE_STAGES: readonly PipelineStage[] = ["applied", "replied", "interview"];

/** A posting older than this many days is treated as expired: hidden from job lists, and a saved job is closed. */
export const POSTING_MAX_AGE_DAYS = 30;

/** Stages that mean a person wrote back. A rejection is a closed job, not a reply. */
export const REPLIED_STAGES: readonly PipelineStage[] = ["replied", "interview", "offer"];

const DAY_MS = 86_400_000;

export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * True for a follow-up date an older version set on its own: exactly FOLLOW_UP_DAYS after the applied date, on a job
 * with no contact. The owner never chose it, so it is not shown as something to do. A date set by hand that differs
 * from that pattern, or any date on a job with a contact, is kept.
 */
export function isLegacyAutoFollowUp(j: { appliedOn?: string | null; nextFollowUp?: string | null; contactName?: string | null }): boolean {
  return Boolean(j.appliedOn && j.nextFollowUp && !j.contactName && j.nextFollowUp === addDays(j.appliedOn, FOLLOW_UP_DAYS));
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

/**
 * True when the posting date is known and more than `days` days before `today` (both ISO dates; only the date part is read).
 * An unknown or unreadable date is never expired: a missing fact is not evidence that a posting is old.
 */
export function isPostingExpired(postedOn: string | undefined | null, today: string, days: number = POSTING_MAX_AGE_DAYS): boolean {
  if (!postedOn) return false;
  const posted = Date.parse(`${postedOn.slice(0, 10)}T00:00:00Z`);
  const now = Date.parse(`${today.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(posted) || Number.isNaN(now)) return false;
  return Math.round((now - posted) / DAY_MS) > days;
}

/** Saved jobs (saved or fit-checked, never applied to) whose stored posting date has expired. Jobs with no posting date are left alone. */
export function expiredSaved<T extends { stage: PipelineStage; postedOn?: string }>(records: T[], today: string): T[] {
  return records.filter((j) => (j.stage === "saved" || j.stage === "fit-checked") && isPostingExpired(j.postedOn, today));
}
