"use client";

import { startTransition, useActionState, useState, type FormEvent } from "react";
import { interviewProgress } from "@/lib/hosted/interviews";
import { MAX_ANSWER_CHARS, MAX_QUESTIONS, type Interview, type InterviewTurn } from "@/lib/stores/types";
import { answerInterview, startInterview, type InterviewFormState } from "../interview-actions";
import { formatDate } from "../../ui";

/**
 * Practice interviews on one job: start one, answer the questions one at a time, read the feedback, and look
 * back at past interviews. Nothing is sent to the employer or anyone else. While an interview is open, no second one can be started.
 * The start button is disabled, with the reason shown, until the job has posting text.
 */

function useSubmit(action: (prev: InterviewFormState, fd: FormData) => Promise<InterviewFormState>) {
  const [state, run, pending] = useActionState<InterviewFormState, FormData>(action, null);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => run(data));
  };
  return { state, submit, pending };
}

function Status({ message }: { message?: string }) {
  return <p role="status" aria-live="polite" className={`text-sm ${message ? "font-medium" : "sr-only"}`}>{message ?? ""}</p>;
}

function Transcript({ turns }: { turns: InterviewTurn[] }) {
  return (
    <ol className="mt-4 grid gap-3">
      {turns.map((t, i) => (
        <li key={i} className="rounded-2xl p-4" style={t.role === "interviewer" ? { background: "color-mix(in oklab, var(--butter) 18%, transparent)" } : undefined}>
          <p className="text-xs font-medium uppercase tracking-wide text-[var(--muted)]">{t.role === "interviewer" ? "Interviewer" : "You"}</p>
          <p className="mt-1 max-w-prose whitespace-pre-wrap text-sm leading-relaxed">{t.text}</p>
        </li>
      ))}
    </ol>
  );
}

function Feedback({ text }: { text: string }) {
  return (
    <div className="mt-4">
      <h4 className="text-sm font-medium">Feedback</h4>
      <p className="mt-1 max-w-prose whitespace-pre-wrap text-sm leading-relaxed">{text}</p>
    </div>
  );
}

function StartForm({ jobId, eligible, reason }: { jobId: number; eligible: boolean; reason?: string }) {
  const { state, submit, pending } = useSubmit(startInterview);
  return (
    <form onSubmit={submit} className="mt-4 grid gap-3">
      <input type="hidden" name="id" value={jobId} />
      <p id="iv-start-d" className="text-sm text-[var(--muted)]">
        {eligible
          ? `Claude plays the interviewer for this job and asks ${MAX_QUESTIONS} questions, one at a time, then gives feedback based only on your answers and your profile. It sees this job's title, company and posting text, plus your first name, headline, skills and past roles. Each question uses some of your AI allowance. Nothing is sent to the employer or anyone else.`
          : reason}
      </p>
      <Status message={state?.message} />
      <div>
        <button type="submit" disabled={pending || !eligible} aria-describedby="iv-start-d" className="btn btn-primary">{pending ? "Starting…" : "Start a practice interview"}</button>
      </div>
    </form>
  );
}

/** Keyed by transcript length on the page, so the box empties once the next question arrives and keeps the text if the turn failed. */
function AnswerBox() {
  const [count, setCount] = useState(0);
  return (
    <div className="grid gap-1">
      <label htmlFor="iv-answer" className="text-sm font-medium">Your answer</label>
      <textarea
        id="iv-answer"
        name="answer"
        rows={6}
        maxLength={MAX_ANSWER_CHARS}
        required
        aria-describedby="iv-answer-count"
        onChange={(e) => setCount(e.currentTarget.value.length)}
        className="field rounded-2xl"
      />
      <p id="iv-answer-count" className="text-xs text-[var(--muted)]">{`${count} of ${MAX_ANSWER_CHARS} characters`}</p>
    </div>
  );
}

function OpenInterview({ jobId, interview }: { jobId: number; interview: Interview }) {
  const { state, submit, pending } = useSubmit(answerInterview);
  const progress = interviewProgress(interview.transcript);
  const message = state?.status === "finished" ? "Interview finished. Your feedback is below." : state?.message;
  return (
    <div className="mt-6">
      <h3 className="text-lg font-medium">{`Question ${Math.max(progress.asked, 1)} of ${MAX_QUESTIONS}`}</h3>
      <Transcript turns={interview.transcript} />
      <form onSubmit={submit} className="mt-4 grid gap-3">
        <input type="hidden" name="id" value={jobId} />
        <input type="hidden" name="interviewId" value={interview.id} />
        {progress.awaiting === "answer" ? <AnswerBox key={interview.transcript.length} /> : null}
        <Status message={message} />
        <div>
          <button type="submit" disabled={pending} className="btn btn-primary">
            {pending ? "Waiting for Claude…" : progress.awaiting === "answer" ? "Save my answer" : "Continue the interview"}
          </button>
        </div>
      </form>
    </div>
  );
}

export function PracticeInterview({ jobId, eligible, reason, interviews }: { jobId: number; eligible: boolean; reason?: string; interviews: Interview[] }) {
  // The list is newest first; at most one is open at a time.
  const open = interviews.find((i) => !i.done);
  const past = interviews.filter((i) => i.done);
  return (
    <>
      {open ? <OpenInterview jobId={jobId} interview={open} /> : <StartForm jobId={jobId} eligible={eligible} reason={reason} />}
      <h3 className="mt-8 text-lg font-medium">Past interviews</h3>
      {past.length === 0 ? (
        <p className="mt-2 text-sm text-[var(--muted)]">No practice interviews yet.</p>
      ) : (
        <ul className="mt-3 grid gap-4">
          {past.map((i) => (
            <li key={i.id} className="rounded-2xl border border-[var(--glass-border)] p-4">
              <p className="text-xs text-[var(--muted)]">{`Finished interview from ${formatDate(i.createdAt)}`}</p>
              {i.feedback ? <Feedback text={i.feedback} /> : null}
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer underline underline-offset-4">The questions and your answers</summary>
                <Transcript turns={i.transcript} />
              </details>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
