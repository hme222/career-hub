"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { COVER_LETTER_SYSTEM, coverLetterRequestText, draftCoverLetter, MAX_COVER_OUTPUT_TOKENS, type CoverLetterOptions } from "@/lib/ai/draft-cover-letter";
import { capDeps, estimateCents, withAiBudget } from "@/lib/hosted/cap";
import { coverLetterEligibility } from "@/lib/hosted/cover-letters";
import { emptyProfile } from "@/lib/hosted/profile";
import { usageClient } from "@/lib/hosted/usage-client";
import { MAX_COVER_LETTER_CHARS } from "@/lib/stores/types";
import { hostedContext } from "../deps";
import { aiOffMessage, approvalHandlers, parseJobId, settleCents, type ApprovalFormState } from "./action-helpers";

/**
 * Cover letter drafts. The user id always comes from the session (requireUser, via hostedContext); the only
 * identifiers read from a form are the job id and the letter id, and the stores only find them among that
 * user's own rows. Nothing here sends anything: a letter is text the friend reviews, approves and copies herself.
 *
 * requestCoverLetter asks the model, so it goes through withAiBudget like the follow-up drafts: nothing is
 * sent to Anthropic unless the reservation succeeds, and nothing is saved unless the reply is usable. A job with
 * no posting text, or a profile with no past roles and no skills, is refused before anything is reserved.
 * editCoverLetter and approveCoverLetter never call the model and never touch the cap.
 */

export type CoverLetterFormState = ApprovalFormState;

const handlers = approvalHandlers({ store: (s) => s.coverLetters, idField: "letterId", maxChars: MAX_COVER_LETTER_CHARS, noun: "letter" });

export async function requestCoverLetter(_prev: CoverLetterFormState, formData: FormData): Promise<CoverLetterFormState> {
  const { user, stores } = await hostedContext();
  const pipelineId = parseJobId(formData);

  const off = aiOffMessage();
  if (off) return { message: off };

  // Only the signed-in user's own job: anything else goes back to the list, and nothing is reserved or sent.
  const job = await stores.pipeline.get(user.id, pipelineId);
  if (!job) redirect("/h/jobs");

  const profile = (await stores.profile.get(user.id)) ?? emptyProfile(user.email);
  const gate = coverLetterEligibility(job, profile);
  if (!gate.eligible) return { message: gate.reason };

  // The user's own saved writing sample, if any: read for the session user only, never from the form.
  const voiceSample = (await stores.voice.get(user.id)) ?? undefined;
  // Only the listed fields: no email, phone, city, last name, education, location or owner-only answers.
  const input: CoverLetterOptions = {
    job: { title: job.title, company: job.company, description: job.description ?? "", stage: job.stage },
    profile: {
      firstName: profile.identity.firstName ?? "",
      ...(profile.identity.headline ? { headline: profile.identity.headline } : {}),
      experience: profile.experience.map((e) => ({ employer: e.employer, title: e.title, start: e.start, ...(e.end ? { end: e.end } : {}) })),
      skills: profile.skills ?? [],
    },
    ...(voiceSample ? { voiceSample } : {}),
  };

  // Sized from the exact (capped, escaped) message that will be sent, plus the system prompt.
  const estimate = estimateCents(COVER_LETTER_SYSTEM.length + coverLetterRequestText(input).length, MAX_COVER_OUTPUT_TOKENS);

  const budget = await withAiBudget(capDeps(usageClient(), user.id), estimate, async () => {
    const r = await draftCoverLetter(input);
    return { result: r, actualCents: settleCents(r, estimate) };
  });
  if (!budget.ok) return { message: budget.message };
  if (!budget.value.ok) return { message: budget.value.message };

  await stores.coverLetters.create(user.id, pipelineId, budget.value.body);
  revalidatePath(`/h/jobs/${pipelineId}`);
  return { status: "saved" };
}

export async function editCoverLetter(_prev: CoverLetterFormState, formData: FormData): Promise<CoverLetterFormState> {
  return handlers.edit(formData);
}

export async function approveCoverLetter(_prev: CoverLetterFormState, formData: FormData): Promise<CoverLetterFormState> {
  return handlers.approve(formData);
}
