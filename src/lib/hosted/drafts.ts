import type { Stores, UserId } from "../stores/types";

/**
 * A follow-up draft can be requested only for a job that is due for a follow-up or stale. Uses the
 * stores' own `dueFollowUps` and `stale`, so the page and the action cannot disagree.
 */
export async function eligibleForDraft(stores: Pick<Stores, "pipeline">, userId: UserId, jobId: number, today: string): Promise<boolean> {
  const [due, stale] = await Promise.all([stores.pipeline.dueFollowUps(userId, today), stores.pipeline.stale(userId, today)]);
  return [...due, ...stale].some((j) => j.id === jobId);
}

const DAY_MS = 86_400_000;

/** Whole days from the applied date (or, when none, the last change) to today; never negative. Both are ISO dates or timestamps. */
export function daysSince(job: { appliedOn?: string; updatedAt: string }, today: string): number {
  const from = (job.appliedOn ?? job.updatedAt).slice(0, 10);
  const n = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}
