"use client";

import { startTransition, useActionState, useState, type FormEvent } from "react";
import { MAX_DRAFT_CHARS, type FollowUpDraft } from "@/lib/stores/types";
import { formatDate } from "../../ui";
import { approveDraft, editDraft, requestDraft, type DraftFormState } from "../draft-actions";

/**
 * The follow-up drafts list and its forms. Every row says "Draft, not sent": the app never sends. A draft
 * can be edited at any time (an edit sends an approved draft back to draft) and approved when it has text.
 * Copy shows only once the draft is approved, so the friend copies the text she has agreed to and sends it herself.
 */

export function RequestDraftForm({ jobId, eligible }: { jobId: number; eligible: boolean }) {
  const [state, run, pending] = useActionState<DraftFormState, FormData>(requestDraft, null);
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

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState<"copied" | "failed" | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setDone("copied");
    } catch {
      setDone("failed");
    }
  };
  return (
    <>
      <button type="button" onClick={copy} className="btn btn-ghost">Copy</button>
      <span role="status" aria-live="polite" className={`text-sm ${done ? "" : "sr-only"}`}>
        {done === "copied" ? "Copied. Paste it into your own email or message." : done === "failed" ? "Could not copy. Select the text above and copy it." : ""}
      </span>
    </>
  );
}

function DraftItem({ draft, jobId }: { draft: FollowUpDraft; jobId: number }) {
  const [editing, setEditing] = useState(false);
  const [editState, runEdit, editPending] = useActionState<DraftFormState, FormData>(async (prev, fd) => {
    const next = await editDraft(prev, fd);
    if (next?.status === "saved") setEditing(false);
    return next;
  }, null);
  const [approveState, runApprove, approvePending] = useActionState<DraftFormState, FormData>(approveDraft, null);
  const approved = draft.status === "approved";
  const message = editState?.message ?? approveState?.message;

  const submitEdit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => runEdit(data));
  };
  const submitApprove = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => runApprove(data));
  };

  return (
    <li className="rounded-2xl p-4" style={{ background: "color-mix(in oklab, var(--butter) 18%, transparent)" }}>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--muted)]">
        <span>{formatDate(draft.createdAt)}</span>
        <span className="font-medium text-[var(--ink,inherit)]">{approved ? "Approved" : "Draft"}</span>
        <span>Draft, not sent</span>
      </p>
      {editing ? (
        <form onSubmit={submitEdit} className="mt-3 grid gap-3">
          <input type="hidden" name="id" value={jobId} />
          <input type="hidden" name="draftId" value={draft.id} />
          <label htmlFor={`d-body-${draft.id}`} className="text-sm font-medium">Edit the draft</label>
          <textarea id={`d-body-${draft.id}`} name="body" rows={8} maxLength={MAX_DRAFT_CHARS} defaultValue={draft.body} className="field rounded-2xl" />
          {approved ? <p className="text-xs text-[var(--muted)]">Saving an edit sends this draft back to draft, so you approve it again.</p> : null}
          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={editPending} className="btn btn-primary">{editPending ? "Saving…" : "Save edit"}</button>
            <button type="button" onClick={() => setEditing(false)} className="btn btn-ghost">Cancel</button>
          </div>
        </form>
      ) : (
        <p className="mt-3 max-w-prose whitespace-pre-wrap text-sm leading-relaxed">{draft.body || "(empty)"}</p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {editing ? null : <button type="button" onClick={() => setEditing(true)} className="btn btn-ghost">Edit</button>}
        <form onSubmit={submitApprove}>
          <input type="hidden" name="id" value={jobId} />
          <input type="hidden" name="draftId" value={draft.id} />
          <button type="submit" disabled={approved || approvePending} className="btn btn-primary">{approved ? "Approved" : approvePending ? "Approving…" : "Approve"}</button>
        </form>
        {approved ? <CopyButton text={draft.body} /> : null}
      </div>
      <p role="status" aria-live="polite" className={`mt-2 text-sm ${message ? "font-medium" : "sr-only"}`}>{message ?? ""}</p>
    </li>
  );
}

export function DraftList({ drafts, jobId }: { drafts: FollowUpDraft[]; jobId: number }) {
  if (drafts.length === 0) return <p className="mt-6 text-sm text-[var(--muted)]">No drafts yet.</p>;
  return (
    <ul className="mt-6 grid gap-4">
      {drafts.map((d) => (
        <DraftItem key={`${d.id}-${d.status}-${d.body.length}`} draft={d} jobId={jobId} />
      ))}
    </ul>
  );
}
