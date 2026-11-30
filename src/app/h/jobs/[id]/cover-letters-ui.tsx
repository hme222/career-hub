"use client";

import { startTransition, useActionState, type FormEvent } from "react";
import { MAX_COVER_LETTER_CHARS, type CoverLetter } from "@/lib/stores/types";
import { approveCoverLetter, editCoverLetter, requestCoverLetter, type CoverLetterFormState } from "../cover-letter-actions";
import { ApprovableList, type ApprovableKind } from "./drafts-ui";

/**
 * Cover letter drafts: the same list as follow-up drafts. Every letter says "Draft, not sent", can be edited
 * and approved, and shows Copy only once its stored status is approved. The app never sends anything.
 */

export function RequestCoverLetterForm({ jobId }: { jobId: number }) {
  const [state, run, pending] = useActionState<CoverLetterFormState, FormData>(requestCoverLetter, null);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => run(data));
  };
  const message = state?.status === "saved" ? "Letter added below. Read it, edit it, then approve it." : state?.message;
  return (
    <form onSubmit={submit} className="mt-4 grid gap-3">
      <input type="hidden" name="id" value={jobId} />
      <p id="cl-req-d" className="text-sm text-[var(--muted)]">
        Claude writes a first draft from this job&apos;s title, company, stage and posting text, plus your first name, headline, past roles and skills. It uses some of your AI allowance. Nothing is sent: you review it, approve it and send it yourself.
      </p>
      <p role="status" aria-live="polite" className={`text-sm ${message ? "font-medium" : "sr-only"}`}>{message ?? ""}</p>
      <div>
        <button type="submit" disabled={pending} aria-describedby="cl-req-d" className="btn btn-primary">{pending ? "Writing…" : "Write a cover letter draft"}</button>
      </div>
    </form>
  );
}

const LETTER_KIND: ApprovableKind = {
  idField: "letterId",
  maxChars: MAX_COVER_LETTER_CHARS,
  noun: "letter",
  emptyText: "No cover letters yet.",
  edit: editCoverLetter,
  approve: approveCoverLetter,
};

export function CoverLetterList({ letters, jobId }: { letters: CoverLetter[]; jobId: number }) {
  return <ApprovableList items={letters} jobId={jobId} kind={LETTER_KIND} />;
}
