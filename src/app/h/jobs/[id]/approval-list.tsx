"use client";

import { startTransition, useActionState, useState, type FormEvent } from "react";
import type { ApprovableText } from "@/lib/stores/types";
import { formatDate } from "../../ui";
import type { ApprovalFormState } from "../action-helpers";

/**
 * The shared list for approvable texts (follow-up drafts and cover letters). Every row says "Draft, not sent":
 * the app never sends. A text can be edited at any time (an edit sends an approved one back to draft) and
 * approved when it has text. Copy shows only once the stored status is approved, so the friend copies the text
 * she has agreed to and sends it herself.
 */

export function CopyButton({ text }: { text: string }) {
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

/** What one kind of approvable text (follow-up draft, cover letter) gives the shared list. */
export type ApprovableKind = {
  /** Hidden form field that carries the text's id to the actions. */
  idField: string;
  maxChars: number;
  /** "draft" or "letter": used in the edit label and the re-approval note. */
  noun: string;
  emptyText: string;
  edit: (prev: ApprovalFormState, fd: FormData) => Promise<ApprovalFormState>;
  approve: (prev: ApprovalFormState, fd: FormData) => Promise<ApprovalFormState>;
};

function ApprovableItem({ item, jobId, kind }: { item: ApprovableText; jobId: number; kind: ApprovableKind }) {
  const [editing, setEditing] = useState(false);
  const [editState, runEdit, editPending] = useActionState<ApprovalFormState, FormData>(async (prev, fd) => {
    const next = await kind.edit(prev, fd);
    if (next?.status === "saved") setEditing(false);
    return next;
  }, null);
  const [approveState, runApprove, approvePending] = useActionState<ApprovalFormState, FormData>(kind.approve, null);
  const approved = item.status === "approved";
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
        <span>{formatDate(item.createdAt)}</span>
        <span className="font-medium text-[var(--ink,inherit)]">{approved ? "Approved" : "Draft"}</span>
        <span>Draft, not sent</span>
      </p>
      {editing ? (
        <form onSubmit={submitEdit} className="mt-3 grid gap-3">
          <input type="hidden" name="id" value={jobId} />
          <input type="hidden" name={kind.idField} value={item.id} />
          <label htmlFor={`d-body-${item.id}`} className="text-sm font-medium">Edit the {kind.noun}</label>
          <textarea id={`d-body-${item.id}`} name="body" rows={8} maxLength={kind.maxChars} defaultValue={item.body} className="field rounded-2xl" />
          {approved ? <p className="text-xs text-[var(--muted)]">Saving an edit sends this {kind.noun} back to draft, so you approve it again.</p> : null}
          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={editPending} className="btn btn-primary">{editPending ? "Saving…" : "Save edit"}</button>
            <button type="button" onClick={() => setEditing(false)} className="btn btn-ghost">Cancel</button>
          </div>
        </form>
      ) : (
        <p className="mt-3 max-w-prose whitespace-pre-wrap text-sm leading-relaxed">{item.body || "(empty)"}</p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {editing ? null : <button type="button" onClick={() => setEditing(true)} className="btn btn-ghost">Edit</button>}
        <form onSubmit={submitApprove}>
          <input type="hidden" name="id" value={jobId} />
          <input type="hidden" name={kind.idField} value={item.id} />
          <button type="submit" disabled={approved || approvePending} className="btn btn-primary">{approved ? "Approved" : approvePending ? "Approving…" : "Approve"}</button>
        </form>
        {approved ? <CopyButton text={item.body} /> : null}
      </div>
      <p role="status" aria-live="polite" className={`mt-2 text-sm ${message ? "font-medium" : "sr-only"}`}>{message ?? ""}</p>
    </li>
  );
}

/** Rows newest first as given; the key includes status and length so a saved edit or approval re-renders the row. */
export function ApprovableList({ items, jobId, kind }: { items: ApprovableText[]; jobId: number; kind: ApprovableKind }) {
  if (items.length === 0) return <p className="mt-6 text-sm text-[var(--muted)]">{kind.emptyText}</p>;
  return (
    <ul className="mt-6 grid gap-4">
      {items.map((d) => (
        <ApprovableItem key={`${d.id}-${d.status}-${d.body.length}`} item={d} jobId={jobId} kind={kind} />
      ))}
    </ul>
  );
}
