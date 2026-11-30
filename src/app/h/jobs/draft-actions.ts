"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { DRAFT_SYSTEM, draftFollowUp, MAX_DRAFT_OUTPUT_TOKENS } from "@/lib/ai/draft-follow-up";
import { capDeps, estimateCents, withAiBudget } from "@/lib/hosted/cap";
import { daysSince, eligibleForDraft } from "@/lib/hosted/drafts";
import { emptyProfile } from "@/lib/hosted/profile";
import { usageClient } from "@/lib/hosted/usage-client";
import { MAX_DRAFT_CHARS } from "@/lib/stores/types";
import { hostedContext, todayIso } from "../deps";
import { aiOffMessage, approvalHandlers, parseJobId, settleCents, type ApprovalFormState } from "./action-helpers";

/**
 * Follow-up drafts. The user id always comes from the session; the only identifiers read from a form are
 * the job id and the draft id, and the stores only find them among that user's own rows. Nothing here
 * sends anything: a draft is text the friend reviews, approves and copies herself.
 *
 * requestDraft asks the model, so it goes through withAiBudget exactly like the notes action: nothing is
 * sent to Anthropic unless the reservation succeeds, and nothing is saved unless the reply is usable.
 * editDraft and approveDraft never call the model and never touch the cap.
 */

export type DraftFormState = ApprovalFormState;

const handlers = approvalHandlers({ store: (s) => s.drafts, idField: "draftId", maxChars: MAX_DRAFT_CHARS, noun: "draft" });

export async function requestDraft(_prev: DraftFormState, formData: FormData): Promise<DraftFormState> {
  const { user, stores } = await hostedContext();
  const pipelineId = parseJobId(formData);

  const off = aiOffMessage();
  if (off) return { message: off };

  // Only the signed-in user's own job: anything else goes back to the list, and nothing is reserved or sent.
  const job = await stores.pipeline.get(user.id, pipelineId);
  if (!job) redirect("/h/jobs");

  const today = todayIso();
  if (!(await eligibleForDraft(stores, user.id, pipelineId, today))) {
    return { message: "A draft can only be written for a job that is due for a follow-up or has been quiet for a while." };
  }

  const identity = ((await stores.profile.get(user.id)) ?? emptyProfile(user.email)).identity;
  const senderFirstName = identity.firstName ?? "";
  const senderHeadline = identity.headline || undefined;
  // The user's own saved writing sample, if any: read for the session user only, never from the form.
  const voiceSample = (await stores.voice.get(user.id)) ?? undefined;
  const input = {
    job: { title: job.title, company: job.company, stage: job.stage, appliedOn: job.appliedOn, contactName: job.contactName },
    senderFirstName,
    senderHeadline,
    daysSince: daysSince(job, today),
    ...(voiceSample ? { voiceSample } : {}),
  };

  // "<" is counted as the six characters it becomes when escaped inside the data block.
  const text = [job.title, job.company, job.stage, job.appliedOn, job.contactName, senderFirstName, senderHeadline, voiceSample].join("");
  const inputChars = DRAFT_SYSTEM.length + text.length + 400 + 5 * (text.match(/</g)?.length ?? 0);
  const estimate = estimateCents(inputChars, MAX_DRAFT_OUTPUT_TOKENS);

  const budget = await withAiBudget(capDeps(usageClient(), user.id), estimate, async () => {
    const r = await draftFollowUp(input);
    return { result: r, actualCents: settleCents(r, estimate) };
  });
  if (!budget.ok) return { message: budget.message };
  if (!budget.value.ok) return { message: budget.value.message };

  await stores.drafts.create(user.id, pipelineId, budget.value.body);
  revalidatePath(`/h/jobs/${pipelineId}`);
  return { status: "saved" };
}

export async function editDraft(_prev: DraftFormState, formData: FormData): Promise<DraftFormState> {
  return handlers.edit(formData);
}

export async function approveDraft(_prev: DraftFormState, formData: FormData): Promise<DraftFormState> {
  return handlers.approve(formData);
}
