import { fitCheck, type Rating } from "@/lib/fit/check";
import type { PipelineRecord, PipelineStage } from "@/lib/jobs/types";
import type { Profile } from "@/lib/profile/schema";

/**
 * "Best fit" ranking over the user's own saved roles. Pure and deterministic: no network, no AI
 * call, no storage. Each role is scored from its own fitCheck result only, so nothing from another
 * record (or from profile fields fitCheck does not use) can reach a role's reasons or gaps.
 */

/** Only roles not yet applied to are ranked: applied, replied, interview, offer and closed are left out. */
export const RANKABLE_STAGES: readonly PipelineStage[] = ["saved", "fit-checked"];

/** Points per scorecard row, by rating. Strong weighs most; unclear and missing weigh nothing. */
export const RATING_WEIGHTS: Record<Rating, number> = { strong: 3, partial: 1, unclear: 0, missing: 0 };

/** Most reasons and gaps shown per role. */
export const MAX_NOTES = 3;

/** score is a whole percent 0-100; matchedCount of totalCount listed requirements are strong matches. */
export type RankedRole = { record: PipelineRecord; score: number; reasons: string[]; gaps: string[]; matchedCount: number; totalCount: number };

/** Ranking needs skills in the profile; without them every role would only show "no matches". */
export const hasRankableProfile = (profile: Profile | undefined): boolean => !!profile && (profile.skills ?? []).length > 0;

const NO_TEXT_GAP = "The posting text is missing, so fit cannot be judged. Add it to the job.";

/** What a score shows: the same fields for a saved role and for a board role. */
export type FitScore = Pick<RankedRole, "score" | "reasons" | "gaps" | "matchedCount" | "totalCount">;

/** Score one posting against a profile. The number comes from the scorecard in code, never from a model. */
export function scoreFit(profile: Profile, job: { title: string; company: string; description: string }): FitScore {
  if (!job.description.trim()) return { score: 0, reasons: [], gaps: [NO_TEXT_GAP], matchedCount: 0, totalCount: 0 };

  const fit = fitCheck(job, profile);
  const totalCount = fit.scorecard.length;
  const matchedCount = fit.scorecard.filter((r) => r.rating === "strong").length;
  const weighted = fit.scorecard.reduce((sum, row) => sum + RATING_WEIGHTS[row.rating], 0);
  // Whole percent of the best possible weighted sum, so posting length does not decide the order.
  const score = totalCount ? Math.round((100 * weighted) / (RATING_WEIGHTS.strong * totalCount)) : 0;
  const matched = fit.scorecard.filter((r) => r.rating === "strong").map((r) => `Matches: ${r.line}`);
  const missing = fit.scorecard.filter((r) => r.rating === "missing").map((r) => `Not in your profile: ${r.line}`);
  const partial = fit.scorecard.filter((r) => r.rating === "partial").map((r) => `Only partly shown: ${r.line}`);
  return {
    score,
    matchedCount,
    totalCount,
    reasons: [...matched, ...fit.strengths].slice(0, MAX_NOTES),
    gaps: [...missing, ...partial, ...fit.gaps].slice(0, MAX_NOTES),
  };
}

function rankOne(profile: Profile, record: PipelineRecord): RankedRole {
  return { record, ...scoreFit(profile, { title: record.title, company: record.company, description: record.description ?? "" }) };
}

/** Higher score first; ties go to the newer updatedAt, then the higher id so the order never depends on input order. */
export function rankRoles(profile: Profile, records: PipelineRecord[]): RankedRole[] {
  return records
    .filter((r) => RANKABLE_STAGES.includes(r.stage))
    .map((r) => rankOne(profile, r))
    .toSorted((a, b) => b.score - a.score || b.record.updatedAt.localeCompare(a.record.updatedAt) || b.record.id - a.record.id);
}

/** The count line under a ranked role. Only strong rows are counted; the score also weighs partial ones, so the line says "strong". */
export function matchSummary(r: { matchedCount: number; totalCount: number }): string {
  if (!r.totalCount) return "No listed requirements found";
  return `${r.matchedCount} strong ${r.matchedCount === 1 ? "match" : "matches"} of ${r.totalCount} listed requirements`;
}
