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

export type RankedRole = { record: PipelineRecord; score: number; reasons: string[]; gaps: string[] };

const NO_TEXT_GAP = "The posting text is missing, so fit cannot be judged. Add it to the job.";

function rankOne(profile: Profile, record: PipelineRecord): RankedRole {
  const description = record.description ?? "";
  if (!description.trim()) return { record, score: 0, reasons: [], gaps: [NO_TEXT_GAP] };

  const fit = fitCheck({ title: record.title, company: record.company, description }, profile);
  const score = fit.scorecard.reduce((sum, row) => sum + RATING_WEIGHTS[row.rating], 0);
  const matched = fit.scorecard.filter((r) => r.rating === "strong").map((r) => `Matches: ${r.line}`);
  const missing = fit.scorecard.filter((r) => r.rating === "missing").map((r) => `Not in your profile: ${r.line}`);
  const partial = fit.scorecard.filter((r) => r.rating === "partial").map((r) => `Only partly shown: ${r.line}`);
  return {
    record,
    score,
    reasons: [...matched, ...fit.strengths].slice(0, MAX_NOTES),
    gaps: [...missing, ...partial, ...fit.gaps].slice(0, MAX_NOTES),
  };
}

/** Higher score first; ties go to the newer updatedAt, then the higher id so the order never depends on input order. */
export function rankRoles(profile: Profile, records: PipelineRecord[]): RankedRole[] {
  return records
    .filter((r) => RANKABLE_STAGES.includes(r.stage))
    .map((r) => rankOne(profile, r))
    .toSorted((a, b) => b.score - a.score || b.record.updatedAt.localeCompare(a.record.updatedAt) || b.record.id - a.record.id);
}
