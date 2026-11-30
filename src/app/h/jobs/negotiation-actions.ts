"use server";

import { redirect } from "next/navigation";
import { adviseNegotiation, MAX_NEGOTIATION_OUTPUT_TOKENS, NEGOTIATION_SYSTEM, negotiationRequestText, type NegotiationOptions } from "@/lib/ai/negotiation-advice";
import { capDeps, estimateCents, withAiBudget } from "@/lib/hosted/cap";
import { MAX_NEGOTIATION_BASE_CHARS, MAX_NEGOTIATION_GOALS_CHARS, MAX_NEGOTIATION_OTHER_CHARS, negotiationEligibility } from "@/lib/hosted/negotiation";
import { usageClient } from "@/lib/hosted/usage-client";
import { hostedContext } from "../deps";
import { aiOffMessage, parseJobId, settleCents } from "./action-helpers";

/**
 * Negotiation advice for one saved job. The user id always comes from the session (requireUser, via
 * hostedContext); the only identifier read from the form is the job id, and the store finds it only among that
 * user's own rows. Nothing is stored and nothing is sent: the advice is returned to the page and shown once.
 * The offer, goals and advice are never logged.
 *
 * Exactly one withAiBudget call per request. The job's stage and the typed inputs are checked before anything is
 * reserved. Over-long fields are cut to their caps, never refused or echoed back.
 */

export type NegotiationFormState = { status?: "advised"; advice?: string; message?: string } | null;

/** Trimmed text from the form, cut to `max`. */
const typed = (fd: FormData, key: string, max: number): string => String(fd.get(key) ?? "").trim().slice(0, max).trim();

export async function requestNegotiationAdvice(_prev: NegotiationFormState, formData: FormData): Promise<NegotiationFormState> {
  const { user, stores } = await hostedContext();
  const pipelineId = parseJobId(formData);
  const base = typed(formData, "base", MAX_NEGOTIATION_BASE_CHARS);
  const other = typed(formData, "other", MAX_NEGOTIATION_OTHER_CHARS);
  const goals = typed(formData, "goals", MAX_NEGOTIATION_GOALS_CHARS);

  const off = aiOffMessage();
  if (off) return { message: off };

  // Only the signed-in user's own job: anything else goes back to the list, and nothing is reserved or sent.
  const job = await stores.pipeline.get(user.id, pipelineId);
  if (!job) redirect("/h/jobs");

  const gate = negotiationEligibility(job, { base, other, goals });
  if (!gate.eligible) return { message: gate.reason };

  // Only the job's title and company and what was typed: no profile field, posting text, notes or contacts.
  const input: NegotiationOptions = {
    job: { title: job.title, company: job.company },
    offer: { ...(base ? { base } : {}), ...(other ? { other } : {}) },
    ...(goals ? { goals } : {}),
  };

  // Sized from the exact (capped, escaped) message that will be sent, plus the system prompt.
  const estimate = estimateCents(NEGOTIATION_SYSTEM.length + negotiationRequestText(input).length, MAX_NEGOTIATION_OUTPUT_TOKENS);
  const budget = await withAiBudget(capDeps(usageClient(), user.id), estimate, async () => {
    const r = await adviseNegotiation(input);
    return { result: r, actualCents: settleCents(r, estimate) };
  });
  if (!budget.ok) return { message: budget.message };
  if (!budget.value.ok) return { message: budget.value.message };
  return { status: "advised", advice: budget.value.advice };
}
