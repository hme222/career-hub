"use client";

import { useActionState } from "react";
import { markApplied, type MarkResult } from "./actions";

/** The "I applied" control for one packet. `today` is passed in so the date default is stable across server and browser. */
export function MarkApplied({ pipelineId, company, today }: { pipelineId: string; company: string; today: string }) {
  const [r, action, pending] = useActionState<MarkResult, FormData>(markApplied, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3 rounded-2xl p-4" style={{ background: "color-mix(in oklab, var(--mint) 22%, transparent)" }}>
      <input type="hidden" name="id" value={pipelineId} />
      <label className="grid gap-1 text-xs text-[var(--muted)]">
        Day you applied
        <input type="date" name="date" defaultValue={today} max={today} required className="field !py-1.5 text-sm" />
      </label>
      <button className="btn btn-primary !px-5 !py-2 text-sm" disabled={pending} aria-label={`Mark ${company} as applied`}>
        {pending ? "Saving…" : "✓ I applied to this job"}
      </button>
      <span aria-live="polite" className={`text-sm ${r && !r.ok ? "text-red-700" : "text-[var(--muted)]"}`}>
        {r?.message ?? "Moves it out of review and into your applications. Nothing is sent."}
      </span>
    </form>
  );
}
