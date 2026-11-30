"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { COVER_LETTER_SYSTEM, coverLetterRequestText, draftCoverLetter, MAX_COVER_OUTPUT_TOKENS, type CoverLetterOptions } from "@/lib/ai/draft-cover-letter";
import { AI_OFF_MESSAGE } from "@/lib/hosted/chat-copy";
import { capConfig, capDeps, estimateCents, withAiBudget } from "@/lib/hosted/cap";
import { field } from "@/lib/hosted/form";
import { emptyProfile } from "@/lib/hosted/profile";
import { usageClient } from "@/lib/hosted/usage-client";
import { MAX_COVER_LETTER_CHARS } from "@/lib/stores/types";
import { hostedContext } from "../deps";

/**
 * Cover letter drafts. The user id always comes from the session (requireUser, via hostedContext); the only
 * identifiers read from a form are the job id and the letter id, and the stores only find them among that
 * user's own rows. Nothing here sends anything: a letter is text the friend reviews, approves and copies herself.
 *
 * requestCoverLetter asks the model, so it goes through withAiBudget like the follow-up drafts: nothing is
 * sent to Anthropic unless the reservation succeeds, and nothing is saved unless the reply is usable.
 * editCoverLetter and approveCoverLetter never call the model and never touch the cap.
 */

export type CoverLetterFormState = { status?: "saved" | "approved"; message?: string } | null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const jobId = (fd: FormData): number => {
  const raw = field(fd, "id");
  if (raw === undefined || !/^\d{1,15}$/.test(raw) || Number(raw) <= 0) throw new Error("Value for id is not valid.");
  return Number(raw);
};
const letterId = (fd: FormData): string => {
  const raw = field(fd, "letterId");
  if (raw === undefined || !UUID.test(raw)) throw new Error("Value for letterId is not valid.");
  return raw;
};

export async function requestCoverLetter(_prev: CoverLetterFormState, formData: FormData): Promise<CoverLetterFormState> {
  const { user, stores } = await hostedContext();
  const pipelineId = jobId(formData);

  const caps = capConfig();
  if (caps.perUserCents <= 0 || caps.ceilingCents <= 0) return { message: AI_OFF_MESSAGE };

  // Only the signed-in user's own job: anything else goes back to the list, and nothing is reserved or sent.
  const job = await stores.pipeline.get(user.id, pipelineId);
  if (!job) redirect("/h/jobs");

  const profile = (await stores.profile.get(user.id)) ?? emptyProfile(user.email);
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
    // Any response Anthropic returned is billed, refusals and unreadable replies included: settle to its cost (or the
    // reservation if usage is unknown). Release in full (0) only when no response arrived (thrown or connection error).
    return { result: r, actualCents: r.ok ? r.actualCents : (r.actualCents ?? (r.billed ? estimate : 0)) };
  });
  if (!budget.ok) return { message: budget.message };
  if (!budget.value.ok) return { message: budget.value.message };

  await stores.coverLetters.create(user.id, pipelineId, budget.value.body);
  revalidatePath(`/h/jobs/${pipelineId}`);
  return { status: "saved" };
}

export async function editCoverLetter(_prev: CoverLetterFormState, formData: FormData): Promise<CoverLetterFormState> {
  const { user, stores } = await hostedContext();
  const pipelineId = jobId(formData);
  const id = letterId(formData);
  const body = field(formData, "body", MAX_COVER_LETTER_CHARS) ?? "";
  try {
    await stores.coverLetters.edit(user.id, id, body);
  } catch (e) {
    // Store messages name the problem, never the text.
    return { message: e instanceof Error ? e.message : "The letter could not be saved." };
  }
  revalidatePath(`/h/jobs/${pipelineId}`);
  return { status: "saved" };
}

export async function approveCoverLetter(_prev: CoverLetterFormState, formData: FormData): Promise<CoverLetterFormState> {
  const { user, stores } = await hostedContext();
  const pipelineId = jobId(formData);
  const id = letterId(formData);
  try {
    await stores.coverLetters.approve(user.id, id);
  } catch (e) {
    return { message: e instanceof Error ? e.message : "The letter could not be approved." };
  }
  revalidatePath(`/h/jobs/${pipelineId}`);
  return { status: "approved" };
}
