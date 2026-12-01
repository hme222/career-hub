import { CLOSED_REASONS, closedReasonNote, type ClosedReason } from "@/lib/hosted/jobs-view";
import { PIPELINE_STAGES, type PipelineRecord, type PipelineStage } from "./types";

/**
 * What changing a job's stage from the owner dashboard writes. Pure, so the rule is tested apart from the
 * database. The pipeline's own update fills in the applied date and the follow-up when a job moves to Applied.
 *
 * The closed reason is one "Closed reason: …" line inside the job's notes. Moving to Closed adds or replaces
 * that line and keeps every other note; moving out of Closed removes it. Notes the owner wrote are never lost.
 */

const REASON_LINE = /^Closed reason: .*$/m;

export const isPipelineStage = (v: unknown): v is PipelineStage => typeof v === "string" && (PIPELINE_STAGES as string[]).includes(v);
export const isClosedReason = (v: unknown): v is ClosedReason => typeof v === "string" && Object.hasOwn(CLOSED_REASONS, v);

function withoutReason(notes: string | undefined): string | undefined {
  const kept = (notes ?? "").replace(REASON_LINE, "").replace(/\n{2,}/g, "\n").trim();
  return kept || undefined;
}

export function stageChange(
  job: Pick<PipelineRecord, "stage" | "notes">,
  stage: PipelineStage,
  reason?: ClosedReason,
): { stage: PipelineStage; notes?: string } {
  const rest = withoutReason(job.notes);
  if (stage === "closed" && reason) {
    return { stage, notes: rest ? `${closedReasonNote(reason)}\n${rest}` : closedReasonNote(reason) };
  }
  // Leaving Closed, or closing with no reason: drop any old reason line, keep the owner's own notes.
  const changed = rest !== (job.notes?.trim() || undefined);
  return changed ? { stage, notes: rest ?? "" } : { stage };
}
