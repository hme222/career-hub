"use client";

import { startTransition, useActionState, type FormEvent } from "react";
import { MAX_VALUE } from "@/lib/hosted/form";
import { askHub, type ChatState } from "./actions";

export function ChatForm({ chatId }: { chatId?: string }) {
  const [state, run, pending] = useActionState<ChatState, FormData>(askHub, null);
  // Submitted by hand so the question is still there if the answer cannot be given.
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => run(data));
  };

  return (
    <form onSubmit={submit} className="glass mt-8 grid gap-4 rounded-3xl p-6 sm:p-8">
      {chatId ? <input type="hidden" name="chatId" value={chatId} /> : null}
      <div>
        <label htmlFor="q" className="text-sm font-medium">Your question</label>
        <textarea id="q" name="question" required rows={3} maxLength={MAX_VALUE} aria-describedby="q-d" className="field rounded-2xl mt-1.5" />
        <p id="q-d" className="mt-1 text-xs text-[var(--muted)]">Up to {MAX_VALUE} characters. The answer is based on your own job list only.</p>
      </div>
      <p role="status" aria-live="polite" className={`text-sm ${state?.message ? "font-medium" : "sr-only"}`}>{state?.message ?? ""}</p>
      <div>
        <button type="submit" disabled={pending} className="btn btn-primary">{pending ? "Thinking…" : "Ask"}</button>
      </div>
    </form>
  );
}
