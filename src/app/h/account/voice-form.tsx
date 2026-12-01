"use client";

import { useActionState } from "react";
import { removeVoice, saveVoice, type VoiceFormState } from "./voice-actions";

const MAX = 3000; // MAX_VOICE_CHARS in src/lib/stores/types.ts; the server enforces it too.

export function VoiceForm({ initial }: { initial: string }) {
  const [saved, save, saving] = useActionState<VoiceFormState, FormData>(saveVoice, null);
  const [removed, remove, removing] = useActionState<VoiceFormState, FormData>(removeVoice, null);
  const state = removed?.status ? removed : saved;
  const message = state?.message ?? (state?.status === "saved" ? "Saved." : state?.status === "removed" ? "Removed." : "");
  return (
    <div className="mt-4 grid gap-4">
      <form action={save} className="grid gap-4">
        <div>
          <label htmlFor="voice-sample" className="text-sm font-medium">A short example of how you write</label>
          {/* key remounts the box after a remove so it shows empty */}
          <textarea
            key={removed?.status === "removed" ? "removed" : "kept"}
            id="voice-sample"
            name="sample"
            rows={6}
            maxLength={MAX}
            defaultValue={removed?.status === "removed" ? "" : initial}
            aria-describedby="voice-d"
            className="field mt-1.5"
          />
          <p id="voice-d" className="mt-1 text-xs text-[var(--muted)]">Up to {MAX} characters. Other friends can&apos;t see it. It goes to Anthropic only as a tone reference when you ask for a draft.</p>
        </div>
        <div>
          <button type="submit" disabled={saving} className="btn btn-primary">{saving ? "Saving…" : "Save my voice"}</button>
        </div>
      </form>
      <form action={remove}>
        <button type="submit" disabled={removing} className="btn btn-ghost">{removing ? "Removing…" : "Remove"}</button>
      </form>
      <p role="status" aria-live="polite" className={`text-sm ${message ? "font-medium" : "sr-only"}`}>{message}</p>
    </div>
  );
}
