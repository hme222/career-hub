"use client";

import { useActionState, useState } from "react";
import { askHub, type AskState } from "./ask-actions";

const SUGGESTIONS = ["Where do my applications stand?", "What are my best matches?", "Who has replied?", "How is my portfolio doing?", "What is missing from my profile?"];

export function AskBox() {
  const [state, action, pending] = useActionState<AskState, FormData>(askHub, null);
  const [claude, setClaude] = useState(true);
  const hidden = (
    <>
      <input type="hidden" name="mode" value={claude ? "claude" : "local"} />
      <input type="hidden" name="history" value={JSON.stringify(state?.history ?? [])} />
    </>
  );

  return (
    <div>
      <form action={action} className="flex flex-col gap-2 sm:flex-row">
        {hidden}
        <label htmlFor="ask-q" className="sr-only">Ask your hub a question</label>
        <input id="ask-q" name="question" maxLength={300} autoComplete="off" placeholder="Ask about your jobs, replies, portfolio…" className="field flex-1" />
        <button className="btn btn-primary" disabled={pending}>{pending ? "Thinking…" : "Ask"}</button>
      </form>
      <label className="mt-3 flex items-start gap-2 text-xs text-[var(--muted)]">
        <input type="checkbox" checked={claude} onChange={(e) => setClaude(e.target.checked)} className="mt-0.5" />
        <span>
          Use Claude. This sends a summary of your search (job titles, companies, stages, email subjects, scores, portfolio totals) to Anthropic. It never sends contact details, notes, links, or your profile values. Untick to keep the question on this Mac.
        </span>
      </label>
      <ul className="mt-3 flex flex-wrap gap-2">
        {SUGGESTIONS.map((s) => (
          <li key={s}>
            <form action={action}>
              {hidden}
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
            {state.note ? <p className="mt-2 rounded-lg p-2 text-xs" style={{ background: "color-mix(in oklab, var(--butter) 40%, transparent)" }}>{state.note}</p> : null}
            <div className="mt-2 space-y-2">
              {state.lines.map((l, i) => <p key={i} className="whitespace-pre-line">{l}</p>)}
            </div>
            <p className="mt-3 text-xs text-[var(--muted)]">
              {state.source === "claude" ? `Answered by Claude${state.cost ? ` · ${state.cost}` : ""}` : "Answered on this Mac"}
            </p>
            {state.sent ? (
              <details className="mt-2 text-xs">
                <summary className="cursor-pointer text-[var(--muted)]">Exactly what was sent to Anthropic</summary>
                <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap rounded-xl bg-[var(--glass)] p-3">{state.sent}</pre>
              </details>
            ) : null}
          </div>
        ) : null}
      </div>
      <p className="mt-3 text-xs text-[var(--muted)]">It can only read and explain. It cannot send, apply, or change anything.</p>
    </div>
  );
}
