"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import type { Assessment } from "@/lib/discovery/check";
import { ConfirmStep } from "../dashboard/confirm-step";
import { draftMyPackage, type PackageState } from "./package-action";

/**
 * The "Draft my package" button under a check result. Drafts only: it saves a packet and builds a resume on this Mac
 * and sends nothing. If a packet for this job is already saved, the button becomes "Replace my earlier draft" and asks first.
 */
export function DraftPackage({ assessment, postingText, url, exists, aiReady }: { assessment: Assessment; postingText: string; url?: string; exists: boolean; aiReady: boolean }) {
  const [state, action, pending] = useActionState<PackageState, FormData>(draftMyPackage, null);
  const formRef = useRef<HTMLFormElement>(null);
  const [asks, setAsks] = useState(0);
  const already = exists || Boolean(state?.saved);
  
  return (
    <section className="glass mt-6 rounded-3xl p-6 sm:p-8" aria-labelledby="draft-package-h">
      <h3 id="draft-package-h" className="font-medium">Draft my package</h3>
      <p className="mt-1 max-w-prose text-sm text-[var(--muted)]">
        Claude drafts a packet for this job with a cover letter, and the hub builds a resume for it. Both stay on this Mac as drafts. Anything only you can write is left as a [YOURS: ...] note.
      </p>
      <form ref={formRef} action={action} className="mt-4">
        <input type="hidden" name="assessment" value={JSON.stringify(assessment)} />
        <input type="hidden" name="postingText" value={postingText} />
        <input type="hidden" name="url" value={url ?? ""} />
        {!aiReady ? (
          <>
            <button type="button" className="btn btn-primary" disabled>Draft my package</button>
            <p className="mt-3 text-sm text-[var(--muted)]">Claude is off because no ANTHROPIC_API_KEY is set. Add it to .env.local and restart the server.</p>
          </>
        ) : pending ? (
          <button type="button" className="btn btn-primary" disabled aria-disabled="true">Drafting your package…</button>
        ) : already ? (
          <div>
            <p className="mb-2 text-sm text-[var(--muted)]">A draft for this job is already saved.</p>
            <ConfirmStep
              key={asks}
              label="Replace my earlier draft"
              question="Replace the saved packet and rebuild the resume for this job?"
              confirmLabel="Yes, replace"
              className="btn btn-primary"
              onConfirm={() => {
                action(withConfirm(new FormData(formRef.current ?? undefined)));
                setAsks((n) => n + 1);
              }}
            />
          </div>
        ) : (
          <button className="btn btn-primary">Draft my package</button>
        )}
      </form>
      <PackageStatus state={state} pending={pending} />
    </section>
  );
}

/** The same fields again, plus the go-ahead to replace the earlier draft. The original is left as it was. */
export function withConfirm(fd: FormData): FormData {
  const out = new FormData();
  for (const [k, v] of fd.entries()) out.append(k, v);
  out.set("confirm", "yes");
  return out;
}

/** The live region under the button. Focus moves to the result when a save or an error arrives, since the button it came from may have changed. */
export function PackageStatus({ state, pending }: { state: PackageState; pending: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const saved = state?.saved;
  useEffect(() => {
    if (!pending && (state?.saved || state?.error)) box.current?.focus();
  }, [state, pending]);
  return (
    <div ref={box} tabIndex={-1} role="status" aria-live="polite" className="mt-4 rounded-2xl text-sm">
      {pending ? <p className="text-[var(--muted)]">Drafting. This can take about a minute.</p> : null}
      {!pending && state?.error ? (
        <p className="rounded-2xl p-4" style={{ background: "color-mix(in oklab, var(--pink) 30%, transparent)" }}>{state.error}</p>
      ) : null}
      {!pending && saved ? (
        <div className="space-y-2 rounded-2xl p-4" style={{ background: "color-mix(in oklab, var(--mint) 35%, transparent)" }}>
          <p><a href="/packets" className="font-medium underline">Saved to Packets</a> <span className="text-[var(--muted)]">({saved.costLabel})</span></p>
          {saved.resume.built ? (
            <p>Resume built: {saved.resume.file} is in {saved.resume.dir}.{saved.resume.note ? ` ${saved.resume.note}` : ""}</p>
          ) : (
            <p>The resume was not built: {saved.resume.reason}</p>
          )}
          <p>Nothing was sent. Review the [YOURS] notes first.</p>
        </div>
      ) : null}
    </div>
  );
}
