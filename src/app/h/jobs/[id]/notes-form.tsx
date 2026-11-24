"use client";

import { startTransition, useActionState, useEffect, useRef, type FormEvent } from "react";
import { MAX_NOTES_CHARS } from "@/lib/stores/types";
import { addNote, type NoteFormState } from "../notes-actions";

/** Add notes from an interview or call. Submitted by hand so the text is still there if it could not be saved; it clears only after a save. */
export function NotesForm({ jobId }: { jobId: number }) {
  const [state, run, pending] = useActionState<NoteFormState, FormData>(addNote, null);
  const formRef = useRef<HTMLFormElement>(null);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => run(data));
  };
  useEffect(() => {
    if (state?.status === "saved") formRef.current?.reset();
  }, [state]);

  const message = state?.status === "saved" ? "Saved with a summary and a next focus." : state?.message;
  return (
    <form ref={formRef} onSubmit={submit} className="mt-4 grid gap-3">
      <input type="hidden" name="id" value={jobId} />
      <div>
        <label htmlFor="n-notes" className="text-sm font-medium">Notes from an interview or call</label>
        <textarea id="n-notes" name="notes" required rows={5} maxLength={MAX_NOTES_CHARS} aria-describedby="n-notes-d" className="field mt-1.5 rounded-2xl" />
        <p id="n-notes-d" className="mt-1 text-xs text-[var(--muted)]">
          Up to {MAX_NOTES_CHARS.toLocaleString("en-US")} characters. Claude reads these notes to write a short summary and suggest what to focus on next. It uses a little of your AI allowance.
        </p>
      </div>
      <p role="status" aria-live="polite" className={`text-sm ${message ? "font-medium" : "sr-only"}`}>{message ?? ""}</p>
      <div>
        <button type="submit" disabled={pending} className="btn btn-primary">{pending ? "Summarizing…" : "Save and summarize"}</button>
      </div>
    </form>
  );
}
