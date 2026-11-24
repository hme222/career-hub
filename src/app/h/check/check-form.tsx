"use client";

import { startTransition, useActionState, type FormEvent } from "react";
import { MAX_DESCRIPTION, MAX_VALUE } from "@/lib/hosted/form";
import { FitPanel } from "../fit-panel";
import { runCheck, type CheckState } from "./actions";

export function CheckForm() {
  const [state, run, pending] = useActionState<CheckState, FormData>(runCheck, null);
  // Submitted by hand so React does not clear the pasted posting when the action returns.
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => run(data));
  };

  return (
    <>
      <form onSubmit={submit} className="glass mt-8 grid gap-6 rounded-3xl p-6 sm:p-8">
        {state?.error ? (
          <p role="alert" className="rounded-xl p-3 text-sm font-medium" style={{ background: "color-mix(in oklab, var(--pink) 30%, transparent)" }}>{state.error}</p>
        ) : null}
        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <label htmlFor="c-title" className="text-sm font-medium">Job title <span aria-hidden>*</span></label>
            <input id="c-title" name="title" required maxLength={MAX_VALUE} autoComplete="off" className="field mt-1.5" />
          </div>
          <div>
            <label htmlFor="c-company" className="text-sm font-medium">Company <span aria-hidden>*</span></label>
            <input id="c-company" name="company" required maxLength={MAX_VALUE} autoComplete="off" className="field mt-1.5" />
          </div>
        </div>
        <div>
          <label htmlFor="c-posting" className="text-sm font-medium">Posting text <span aria-hidden>*</span></label>
          <textarea id="c-posting" name="posting" required rows={12} maxLength={MAX_DESCRIPTION} aria-describedby="c-posting-d" className="field rounded-2xl mt-1.5" />
          <p id="c-posting-d" className="mt-1 text-xs text-[var(--muted)]">Paste the whole posting. Nothing is fetched from a link and nothing is saved by this check.</p>
        </div>
        <div>
          <button type="submit" disabled={pending} className="btn btn-primary">{pending ? "Checking…" : "Check this posting"}</button>
        </div>
      </form>

      {state?.fit && state.listing ? (
        <section aria-labelledby="result-h" className="glass mt-8 rounded-3xl p-6 sm:p-8" aria-live="polite">
          <h2 id="result-h" className="font-display text-2xl font-medium">{state.title}</h2>
          <p className="mb-4 text-[var(--muted)]">{state.company}</p>
          {state.guardNotes?.length ? (
            <div role="note" className="mb-4 rounded-xl p-3 text-sm" style={{ background: "color-mix(in oklab, var(--butter) 40%, transparent)" }}>
              <p className="font-medium">This text has wording aimed at an AI, not a reader. It is shown here and never followed.</p>
              <ul className="mt-1 list-disc pl-5">{state.guardNotes.slice(0, 5).map((n) => <li key={n}>{n}</li>)}</ul>
            </div>
          ) : null}
          <FitPanel fit={state.fit} listing={state.listing} />
        </section>
      ) : null}
    </>
  );
}
