"use client";

import { startTransition, useActionState, type FormEvent } from "react";
import { MAX_DRAFT_CHARS, type FollowUpDraft } from "@/lib/stores/types";
import type { ApprovalFormState } from "../action-helpers";
import { approveDraft, editDraft, requestDraft } from "../draft-actions";
import { ApprovableList, type ApprovableKind } from "./approval-list";

/**
 * The follow-up drafts request form and list. The list is the shared approval list: every row says
 * "Draft, not sent", and Copy shows only once the draft is approved. The app never sends anything.
 */

export function RequestDraftForm({ jobId, eligible }: { jobId: number; eligible: boolean }) {
  const [state, run, pending] = useActionState<ApprovalFormState, FormData>(requestDraft, null);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => run(data));
  };
  const message = state?.status === "saved" ? "Draft added below. Read it, edit it, then approve it." : state?.message;
  return (
    <form onSubmit={submit} className="mt-4 grid gap-3">
      <input type="hidden" name="id" value={jobId} />
      <p id="d-req-d" className="text-sm text-[var(--muted)]">
        {eligible
          ? "Claude writes a short draft from this job's title, company, stage and contact, plus your first name and headline. It uses a little of your AI allowance. Nothing is sent: you review it, approve it and send it yourself."
          : "Drafts are available once this job is due for a follow-up or has been quiet for a while."}
      </p>
      <p role="status" aria-live="polite" className={`text-sm ${message ? "font-medium" : "sr-only"}`}>{message ?? ""}</p>
      <div>
        <button type="submit" disabled={pending || !eligible} aria-describedby="d-req-d" className="btn btn-primary">{pending ? "Writing…" : "Write a follow-up draft"}</button>
      </div>
    </form>
  );
}

const DRAFT_KIND: ApprovableKind = { idField: "draftId", maxChars: MAX_DRAFT_CHARS, noun: "draft", emptyText: "No drafts yet.", edit: editDraft, approve: approveDraft };

export function DraftList({ drafts, jobId }: { drafts: FollowUpDraft[]; jobId: number }) {
  return <ApprovableList items={drafts} jobId={jobId} kind={DRAFT_KIND} />;
}
