import { MAX_QUESTIONS, type InterviewTurn } from "@/lib/stores/types";

/**
 * Pure rules for practice interviews, shared by the page (what to show) and the actions and model module
 * (what to do next), so they cannot disagree.
 */

export type InterviewEligibility = { eligible: true } | { eligible: false; reason: string };

/** A practice interview needs posting text to ask about. A profile is not required to practise. */
export function interviewEligibility(job: { description?: string }): InterviewEligibility {
  return job.description?.trim() ? { eligible: true } : { eligible: false, reason: "Add the posting text to this job first." };
}

export type InterviewProgress = {
  /** Interviewer turns so far. */
  asked: number;
  /** What the transcript needs next: an answer to the last question, or the next model turn. */
  awaiting: "answer" | "question";
  /** True when MAX_QUESTIONS questions have been answered: the next model turn is the feedback, never another question. */
  feedbackDue: boolean;
};

/** Counted from the stored transcript only: the model never decides how long an interview runs. */
export function interviewProgress(transcript: InterviewTurn[]): InterviewProgress {
  const asked = transcript.filter((t) => t.role === "interviewer").length;
  const awaiting = transcript.at(-1)?.role === "interviewer" ? "answer" : "question";
  return { asked, awaiting, feedbackDue: awaiting === "question" && asked >= MAX_QUESTIONS };
}
