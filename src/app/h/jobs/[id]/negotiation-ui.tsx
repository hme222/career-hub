"use client";

import { startTransition, useActionState, useState, type FormEvent } from "react";
import {
  MAX_NEGOTIATION_BASE_CHARS,
  MAX_NEGOTIATION_GOALS_CHARS,
  MAX_NEGOTIATION_OTHER_CHARS,
  NEGOTIATION_INPUTS_MISSING,
} from "@/lib/hosted/negotiation";
import { requestNegotiationAdvice, type NegotiationFormState } from "../negotiation-actions";
import { CopyButton } from "./approval-list";

/**
 * Negotiation help on one job at the interview or offer stage: the friend types what she knows about the offer
 * and what she wants, and Claude suggests how to negotiate. The advice is shown here once, read-only, with Copy:
 * it is not saved and nothing is sent. The button is disabled, with the reason shown, until one field has text.
 */

function Field({ id, name, label, hint, max, rows, value, onChange }: { id: string; name: string; label: string; hint: string; max: number; rows: number; value: string; onChange: (v: string) => void }) {
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <p id={`${id}-hint`} className="text-xs text-[var(--muted)]">{hint}</p>
      {rows === 1 ? (
        <input id={id} name={name} maxLength={max} value={value} aria-describedby={`${id}-hint ${id}-count`} onChange={(e) => onChange(e.currentTarget.value)} className="field rounded-2xl" />
      ) : (
        <textarea id={id} name={name} rows={rows} maxLength={max} value={value} aria-describedby={`${id}-hint ${id}-count`} onChange={(e) => onChange(e.currentTarget.value)} className="field rounded-2xl" />
      )}
      <p id={`${id}-count`} className="text-xs text-[var(--muted)]">{`${value.length} of ${max} characters`}</p>
    </div>
  );
}

export function NegotiationAdvice({ advice }: { advice: string }) {
  return (
    <div className="mt-6 rounded-2xl p-4" style={{ background: "color-mix(in oklab, var(--butter) 18%, transparent)" }}>
      <h3 className="text-sm font-medium">Claude&apos;s suggestions</h3>
      <p className="mt-1 max-w-prose whitespace-pre-wrap break-words text-sm leading-relaxed">{advice}</p>
      <p className="mt-3 text-xs text-[var(--muted)]">This advice is not saved. Copy it now if you want to keep it. It is general preparation help, not legal or financial advice: check any number against sources you trust.</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <CopyButton text={advice} />
      </div>
    </div>
  );
}

export function NegotiationHelp({ jobId }: { jobId: number }) {
  const [state, run, pending] = useActionState<NegotiationFormState, FormData>(requestNegotiationAdvice, null);
  const [base, setBase] = useState("");
  const [other, setOther] = useState("");
  const [goals, setGoals] = useState("");
  const ready = [base, other, goals].some((v) => v.trim());
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => run(data));
  };
  return (
    <>
      <form onSubmit={submit} className="mt-4 grid gap-4">
        <input type="hidden" name="id" value={jobId} />
        <p id="ng-d" className="text-sm text-[var(--muted)]">
          Claude sees only this job&apos;s title and company and what you type below, not your profile. It is told not to make up pay figures and, where you give no number, to tell you what to look up. It uses some of your AI allowance. Nothing is sent to the employer or anyone else.
        </p>
        <Field id="ng-base" name="base" label="Base offer" hint="The base pay they offered, if you know it." max={MAX_NEGOTIATION_BASE_CHARS} rows={1} value={base} onChange={setBase} />
        <Field id="ng-other" name="other" label="Other parts of the offer" hint="For example bonus, time off, start date, remote days or benefits." max={MAX_NEGOTIATION_OTHER_CHARS} rows={4} value={other} onChange={setOther} />
        <Field id="ng-goals" name="goals" label="Your goals" hint="What matters most to you, and what you would like to change." max={MAX_NEGOTIATION_GOALS_CHARS} rows={4} value={goals} onChange={setGoals} />
        {ready ? null : <p id="ng-reason" className="text-sm">{NEGOTIATION_INPUTS_MISSING}</p>}
        <p role="status" aria-live="polite" className={`text-sm ${state?.message ? "font-medium" : "sr-only"}`}>{state?.message ?? ""}</p>
        <div>
          <button type="submit" disabled={pending || !ready} aria-describedby={ready ? "ng-d" : "ng-d ng-reason"} className="btn btn-primary">{pending ? "Asking Claude…" : "Get negotiation help"}</button>
        </div>
      </form>
      {state?.advice ? <NegotiationAdvice advice={state.advice} /> : null}
    </>
  );
}
