"use client";

import { useActionState } from "react";
import { askHub, type AskState } from "./ask-actions";

const SUGGESTIONS = ["Where do my applications stand?", "What are my best matches?", "Who has replied?", "How is my portfolio doing?", "What is missing from my profile?"];

export function AskBox() {
  const [state, action, pending] = useActionState<AskState, FormData>(askHub, null);
  return (
    <div>
      <form action={action} className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="ask-q" className="sr-only">Ask your hub a question</label>
        <input id="ask-q" name="question" maxLength={200} autoComplete="off" placeholder="Ask about your jobs, replies, portfolio…" className="field flex-1" />
        <button className="btn btn-primary" disabled={pending}>{pending ? "Looking…" : "Ask"}</button>
      </form>
      <ul className="mt-3 flex flex-wrap gap-2">
        {SUGGESTIONS.map((s) => (
          <li key={s}>
            <form action={action}>
              <input type="hidden" name="question" value={s} />
              <button className="chip" disabled={pending}>{s}</button>
            </form>
          </li>
        ))}
      </ul>
      <div aria-live="polite" className="mt-4">
        {state ? (
          <div className="rounded-2xl bg-[var(--glass)] p-4">
            <p className="text-xs text-[var(--muted)]">You asked: {state.question}</p>
            <ul className="mt-2 space-y-1.5">
              {state.lines.map((l, i) => <li key={i}>{l}</li>)}
            </ul>
          </div>
        ) : null}
      </div>
      <p className="mt-3 text-xs text-[var(--muted)]">Runs on this Mac. It matches keywords and reads your own data; it is not an AI model and sends nothing to one.</p>
    </div>
  );
}
