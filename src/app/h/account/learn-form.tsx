"use client";

import { useActionState } from "react";
import { setLearnFromApproved, type LearnFormState } from "./voice-actions";

/** The "learn from approved drafts" setting. An unticked box sends no `learn` value, which the server reads as off. */
export function LearnForm({ initial }: { initial: boolean }) {
  const [state, save, saving] = useActionState<LearnFormState, FormData>(setLearnFromApproved, null);
  const checked = state?.status ? state.status === "learn-on" : initial;
  const message = state?.message ?? (state?.status === "learn-on" ? "Learning is on." : state?.status === "learn-off" ? "Learning is off." : "");
  return (
    <form action={save} className="mt-6 grid gap-3">
      <div className="flex items-start gap-3">
        {/* key remounts the box after a save so it shows the saved state */}
        <input
          key={String(checked)}
          id="voice-learn"
          name="learn"
          type="checkbox"
          value="on"
          defaultChecked={checked}
          aria-describedby="voice-learn-d"
          className="mt-1 h-5 w-5"
        />
        <div>
          <label htmlFor="voice-learn" className="text-sm font-medium">Learn from my approved drafts</label>
          <p id="voice-learn-d" className="mt-1 text-xs text-[var(--muted)]">Off by default. Uses your last few approved drafts to match your tone.</p>
        </div>
      </div>
      <div>
        <button type="submit" disabled={saving} className="btn btn-ghost">{saving ? "Saving…" : "Save setting"}</button>
      </div>
      <p role="status" aria-live="polite" className={`text-sm ${message ? "font-medium" : "sr-only"}`}>{message}</p>
    </form>
  );
}
