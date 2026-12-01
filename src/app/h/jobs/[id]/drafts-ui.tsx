"use client";

import { startTransition, useActionState, type FormEvent } from "react";
import { DEFAULT_DRAFT_TONE, DRAFT_TONE_OPTIONS } from "@/lib/hosted/draft-tone";
import { FOLLOW_UP_DAYS, STALE_DAYS } from "@/lib/jobs/constants";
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
          : `Drafts open once a follow-up is due. Set a follow-up date with Edit at the top of this page, or one is set for you ${FOLLOW_UP_DAYS} days after you move this job to Applied. An applied job with no change for ${STALE_DAYS} days opens drafts too.`}
      </p>
      <fieldset disabled={!eligible} className="grid gap-2">
        <legend className="text-sm font-medium">Tone</legend>
        {DRAFT_TONE_OPTIONS.map((o) => (
          <div key={o.value} className="flex items-start gap-3">
            <input
              id={`d-tone-${o.value}`}
              name="tone"
              type="radio"
              value={o.value}
              defaultChecked={o.value === DEFAULT_DRAFT_TONE}
              aria-describedby={o.hint ? `d-tone-${o.value}-d` : undefined}
              className="mt-1 h-5 w-5"
            />
            <div>
              <label htmlFor={`d-tone-${o.value}`} className="text-sm">{o.label}</label>
              {o.hint ? <p id={`d-tone-${o.value}-d`} className="text-xs text-[var(--muted)]">{o.hint}</p> : null}
            </div>
          </div>
        ))}
      </fieldset>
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
