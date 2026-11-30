import type { PipelineStage } from "@/lib/jobs/types";

/**
 * Pure rules for negotiation help, shared by the page (whether the section shows), the client form (button
 * state) and the action (refusal before anything is reserved), so they cannot disagree. Also the per-field caps,
 * kept here so the client form can use them without importing the model module.
 */

/** Longest value sent for each typed field (characters). */
export const MAX_NEGOTIATION_BASE_CHARS = 200;
export const MAX_NEGOTIATION_OTHER_CHARS = 2000;
export const MAX_NEGOTIATION_GOALS_CHARS = 2000;

export const NEGOTIATION_STAGE_MISSING = "Negotiation help opens once this job is at the interview or offer stage.";
export const NEGOTIATION_INPUTS_MISSING = "Add the base offer, other parts of the offer, or your goals first.";

export type NegotiationInputs = { base?: string; other?: string; goals?: string };
export type NegotiationEligibility = { eligible: true } | { eligible: false; reason: string };

export function negotiationOpen(stage: PipelineStage): boolean {
  return stage === "interview" || stage === "offer";
}

export function negotiationEligibility(job: { stage: PipelineStage }, input: NegotiationInputs): NegotiationEligibility {
  if (!negotiationOpen(job.stage)) return { eligible: false, reason: NEGOTIATION_STAGE_MISSING };
  const any = [input.base, input.other, input.goals].some((v) => Boolean(v?.trim()));
  return any ? { eligible: true } : { eligible: false, reason: NEGOTIATION_INPUTS_MISSING };
}
