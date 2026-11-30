"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { INTERVIEW_SYSTEM, interviewRequestText, MAX_INTERVIEW_OUTPUT_TOKENS, nextInterviewTurn, type InterviewOptions } from "@/lib/ai/mock-interview";
import { capDeps, estimateCents } from "@/lib/hosted/cap";
import { interviewEligibility, interviewProgress } from "@/lib/hosted/interviews";
import { emptyProfile } from "@/lib/hosted/profile";
import { usageClient } from "@/lib/hosted/usage-client";
import { INTERVIEW_CHANGED, INTERVIEW_FINISHED, MAX_ANSWER_CHARS, type InterviewTurn, type Stores, type UserId } from "@/lib/stores/types";
import type { PipelineRecord } from "@/lib/jobs/types";
import { hostedContext } from "../deps";
import { aiOffMessage, budgetedCall, parseJobId, parseUuidField } from "./action-helpers";

/**
 * Practice interviews on one saved job. The user id always comes from the session (requireUser, via
 * hostedContext); the only identifiers read from a form are the job id and the interview id, and the stores
 * only find them among that user's own rows. Nothing here sends anything: the friend answers questions in the
 * hub and reads the feedback.
 *
 * Each turn is exactly one withAiBudget call. The answer and the next question (or the feedback) are saved
 * together after the call, guarded by the transcript length read before it: if the reservation is refused or
 * the reply is unusable, nothing is saved, the transcript so far is untouched, and the friend can answer again
 * later. If another tab saved a turn in the meantime, nothing is overwritten and the friend is told to reload.
 */

export type InterviewFormState = { status?: "saved" | "finished"; message?: string } | null;

const NOT_SAVED = "Your answer was not saved, and the interview so far is kept: try again later.";
const NOT_FOUND = "Interview not found.";

/** Only the listed fields: no email, phone, city, last name, education, location or owner-only answers. Start dates only order the roles and are not sent. */
async function interviewInput(stores: Stores, user: { id: UserId; email: string }, job: PipelineRecord, transcript: InterviewTurn[]): Promise<InterviewOptions> {
  const profile = (await stores.profile.get(user.id)) ?? emptyProfile(user.email);
  return {
    job: { title: job.title, company: job.company, description: job.description ?? "" },
    profile: {
      firstName: profile.identity.firstName ?? "",
      ...(profile.identity.headline ? { headline: profile.identity.headline } : {}),
      skills: profile.skills ?? [],
      // start orders the roles newest first in the model module; it is not sent.
      experience: profile.experience.map((e) => ({ employer: e.employer, title: e.title, start: e.start })),
    },
    transcript,
  };
}

/** One model turn through the cap: reserve, ask, settle with settleCents. */
async function askOnce(userId: UserId, input: InterviewOptions) {
  // Sized from the exact (capped, escaped) message that will be sent, plus the system prompt.
  const estimate = estimateCents(INTERVIEW_SYSTEM + interviewRequestText(input), MAX_INTERVIEW_OUTPUT_TOKENS);
  return budgetedCall(() => capDeps(usageClient(), userId), estimate, () => nextInterviewTurn(input));
}

/** Store errors that are safe and useful to show as they are; anything else is rethrown. */
function storeMessage(e: unknown): string {
  if (e instanceof Error && [INTERVIEW_CHANGED, INTERVIEW_FINISHED, NOT_FOUND].includes(e.message)) return e.message;
  throw e;
}

export async function startInterview(_prev: InterviewFormState, formData: FormData): Promise<InterviewFormState> {
  const { user, stores } = await hostedContext();
  const pipelineId = parseJobId(formData);

  const off = aiOffMessage();
  if (off) return { message: off };

  // Only the signed-in user's own job: anything else goes back to the list, and nothing is reserved or sent.
  const job = await stores.pipeline.get(user.id, pipelineId);
  if (!job) redirect("/h/jobs");

  const gate = interviewEligibility(job);
  if (!gate.eligible) return { message: gate.reason };
  if ((await stores.interviews.list(user.id, pipelineId)).some((i) => !i.done)) {
    return { message: "Finish or continue the open interview for this job first." };
  }

  // The first question is asked before anything is saved, so a refusal leaves no empty interview behind.
  const budget = await askOnce(user.id, await interviewInput(stores, user, job, []));
  if (!budget.ok) return { message: budget.message };
  if (!budget.value.ok) return { message: `${budget.value.message} Nothing was saved. Try again.` };
  if (budget.value.done) return { message: "Claude's question could not be read. Nothing was saved. Try again." };

  const interview = await stores.interviews.start(user.id, pipelineId);
  try {
    await stores.interviews.append(user.id, interview.id, 0, [{ role: "interviewer", text: budget.value.text }]);
  } catch (e) {
    return { message: storeMessage(e) };
  }
  revalidatePath(`/h/jobs/${pipelineId}`);
  return { status: "saved" };
}

export async function answerInterview(_prev: InterviewFormState, formData: FormData): Promise<InterviewFormState> {
  const { user, stores } = await hostedContext();
  const pipelineId = parseJobId(formData);
  const interviewId = parseUuidField(formData, "interviewId");
  // Over-long answers are cut to MAX_ANSWER_CHARS, never refused or echoed back.
  const answer = String(formData.get("answer") ?? "").trim().slice(0, MAX_ANSWER_CHARS).trim();

  // Only the user's own interview, on the job named in the form.
  const interview = await stores.interviews.get(user.id, interviewId);
  if (!interview || interview.pipelineId !== pipelineId) return { message: NOT_FOUND };
  if (interview.done) return { message: INTERVIEW_FINISHED };

  const progress = interviewProgress(interview.transcript);
  const pending: InterviewTurn[] = [];
  if (progress.awaiting === "answer") {
    if (!answer) return { message: "Write your answer first." };
    pending.push({ role: "candidate", text: answer });
  }

  const off = aiOffMessage();
  if (off) return { message: `${off} ${NOT_SAVED}` };

  const job = await stores.pipeline.get(user.id, pipelineId);
  if (!job) redirect("/h/jobs");

  const expected = interview.transcript.length;
  const transcript = [...interview.transcript, ...pending];
  // The server decides the length: feedback exactly when MAX_QUESTIONS questions have been answered.
  const finishing = interviewProgress(transcript).feedbackDue;
  const budget = await askOnce(user.id, await interviewInput(stores, user, job, transcript));
  if (!budget.ok) return { message: `${budget.message} ${NOT_SAVED}` };
  if (!budget.value.ok) return { message: `${budget.value.message} ${NOT_SAVED}` };

  const turn = budget.value;
  if (turn.done !== finishing) return { message: `Claude's reply could not be read. ${NOT_SAVED}` };
  try {
    if (finishing) await stores.interviews.finish(user.id, interviewId, expected, pending, turn.feedback ?? turn.text);
    else await stores.interviews.append(user.id, interviewId, expected, [...pending, { role: "interviewer", text: turn.text }]);
  } catch (e) {
    return { message: storeMessage(e) };
  }
  revalidatePath(`/h/jobs/${pipelineId}`);
  return { status: finishing ? "finished" : "saved" };
}
