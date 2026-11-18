"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { parseBlocks } from "@/lib/text/blocks";
import { askHub, type AskState } from "./ask-actions";

const STARTERS: { emoji: string; text: string; tone: string }[] = [
  { emoji: "📋", text: "Where do my applications stand?", tone: "var(--sky)" },
  { emoji: "🎯", text: "What are my best matches?", tone: "var(--mint)" },
  { emoji: "📬", text: "Who has replied?", tone: "var(--pink)" },
  { emoji: "👀", text: "How is my portfolio doing?", tone: "var(--lilac)" },
  { emoji: "📝", text: "What is missing from my profile?", tone: "#ffc7a8" },
];

export type Turn = NonNullable<AskState>;

/** **bold** and `code` only; everything else stays plain text. */
function Inline({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((p, i) =>
        p.startsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong> : p.startsWith("`") ? <code key={i} className="rounded bg-[var(--glass)] px-1">{p.slice(1, -1)}</code> : <span key={i}>{p}</span>,
      )}
    </>
  );
}

function Rich({ text }: { text: string }) {
  return (
    <div className="space-y-2 text-[0.95rem] leading-relaxed">
      {parseBlocks(text).map((b, i) => {
        if (b.kind === "p") return <p key={i}><Inline text={b.text} /></p>;
        if (b.kind === "ul") return <ul key={i} className="list-disc space-y-1 pl-5">{b.items.map((t, j) => <li key={j}><Inline text={t} /></li>)}</ul>;
        if (b.kind === "ol") return <ol key={i} className="list-decimal space-y-1 pl-5">{b.items.map((t, j) => <li key={j}><Inline text={t} /></li>)}</ol>;
        if (b.kind === "table") {
          return (
            <div key={i} className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead><tr className="text-[var(--muted)]">{b.head.map((h) => <th key={h} className="pr-3 pb-1 font-normal">{h}</th>)}</tr></thead>
                <tbody>{b.rows.map((r, j) => <tr key={j} className="border-t border-[var(--glass-border)]">{r.map((c, k) => <td key={k} className="py-1 pr-3"><Inline text={c} /></td>)}</tr>)}</tbody>
              </table>
            </div>
          );
        }
        return null;
      })}
    </div>
  );
}

function CopyAnswer({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="text-xs text-[var(--muted)] underline"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          // clipboard blocked: nothing to do
        }
      }}
    >
      {done ? "Copied ✓" : "Copy"}
    </button>
  );
}

function Typing() {
  return (
    <div className="flex items-center gap-1.5 rounded-2xl rounded-bl-md bg-[var(--glass)] px-4 py-3" role="status" aria-label="Thinking">
      {[0, 1, 2].map((i) => (
        <span key={i} className="size-2 rounded-full motion-safe:animate-pulse" style={{ background: "var(--accent)", animationDelay: `${i * 150}ms` }} />
      ))}
    </div>
  );
}

export function AnswerBubble({ t }: { t: Turn }) {
  const text = t.lines.join("\n\n");
  return (
    <div className="flex items-start gap-2">
      <span aria-hidden className="mt-1 grid size-8 shrink-0 place-items-center rounded-full text-base" style={{ background: "var(--iri)" }}>
        {t.source === "claude" ? "✨" : "🏠"}
      </span>
      <div className="min-w-0 flex-1">
        <div className="rounded-2xl rounded-tl-md bg-[var(--glass)] p-4">
          {t.note ? <p className="mb-2 rounded-lg p-2 text-xs" style={{ background: "color-mix(in oklab, var(--butter) 40%, transparent)" }}>{t.note}</p> : null}
          <Rich text={text} />
        </div>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 pl-1 text-xs text-[var(--muted)]">
          <span className={`badge ${t.source === "claude" ? "badge-lilac" : "badge-mint"}`}>{t.source === "claude" ? "Claude" : "On this Mac"}</span>
          {t.cost ? <span>{t.cost}</span> : null}
          <CopyAnswer text={text} />
        </p>
        {t.sent ? (
          <details className="mt-1 pl-1 text-xs">
            <summary className="cursor-pointer text-[var(--muted)]">What was sent to Anthropic</summary>
            <pre className="mt-2 max-h-52 overflow-auto whitespace-pre-wrap rounded-xl bg-[var(--glass)] p-3">{t.sent}</pre>
          </details>
        ) : null}
      </div>
    </div>
  );
}

/** A finished conversation: each question and its answer, in order. */
export function Transcript({ turns }: { turns: Turn[] }) {
  return (
    <div className="space-y-4">
      {turns.map((t, i) => (
        <div key={i} className="space-y-3">
          <div className="flex justify-end">
            <p className="max-w-[85%] rounded-2xl rounded-br-md px-4 py-2 text-sm font-medium text-[#2a1f3d]" style={{ background: "var(--iri)" }}>{t.question}</p>
          </div>
          <AnswerBubble t={t} />
        </div>
      ))}
    </div>
  );
}

export function AskBox({ initialThread = [] }: { initialThread?: Turn[] }) {
  const [thread, action, pending] = useActionState<Turn[], FormData>(async (prev, fd) => {
    const res = await askHub(null, fd);
    return res ? [...prev, res] : prev;
  }, initialThread);
  const [claude, setClaude] = useState(true);
  const [asked, setAsked] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const chatId = [...thread].reverse().find((t) => t.chatId)?.chatId ?? "";
  const lastClaude = [...thread].reverse().find((t) => t.source === "claude");

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [thread.length, pending]);

  const hidden = (
    <>
      <input type="hidden" name="mode" value={claude ? "claude" : "local"} />
      <input type="hidden" name="chat" value={chatId} />
      <input type="hidden" name="history" value={JSON.stringify(lastClaude?.history ?? [])} />
    </>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="max-h-[48vh] space-y-4 overflow-y-auto pr-1" aria-live="polite">
        {thread.length === 0 && !pending ? (
          <div className="rounded-2xl p-4" style={{ background: "color-mix(in oklab, var(--lilac) 22%, transparent)" }}>
            <p className="font-medium">Hey! Ask me anything about your search.</p>
            <p className="mt-1 text-sm text-[var(--muted)]">I read your jobs, replies, matches, and traffic. I cannot send or change anything. Your chats are saved on this Mac under History.</p>
          </div>
        ) : null}
        {thread.map((t, i) => (
          <div key={i} className="space-y-3">
            <div className="flex justify-end">
              <p className="max-w-[85%] rounded-2xl rounded-br-md px-4 py-2 text-sm font-medium text-[#2a1f3d]" style={{ background: "var(--iri)" }}>{t.question}</p>
            </div>
            <AnswerBubble t={t} />
          </div>
        ))}
        {pending && asked ? (
          <div className="space-y-3">
            <div className="flex justify-end">
              <p className="max-w-[85%] rounded-2xl rounded-br-md px-4 py-2 text-sm font-medium text-[#2a1f3d]" style={{ background: "var(--iri)" }}>{asked}</p>
            </div>
            <div className="flex items-start gap-2">
              <span aria-hidden className="mt-1 grid size-8 shrink-0 place-items-center rounded-full text-base" style={{ background: "var(--iri)" }}>{claude ? "✨" : "🏠"}</span>
              <Typing />
            </div>
          </div>
        ) : null}
        <div ref={end} />
      </div>

      <ul className="flex flex-wrap gap-2">
        {STARTERS.map((s) => (
          <li key={s.text}>
            <form action={action} onSubmit={() => setAsked(s.text)}>
              {hidden}
              <input type="hidden" name="question" value={s.text} />
              <button
                className="rounded-full px-3 py-1.5 text-xs font-medium transition motion-safe:hover:-translate-y-0.5 disabled:opacity-60"
                style={{ background: `color-mix(in oklab, ${s.tone} 40%, transparent)` }}
                disabled={pending}
              >
                <span aria-hidden className="mr-1">{s.emoji}</span>
                {s.text}
              </button>
            </form>
          </li>
        ))}
      </ul>

      <form action={action} onSubmit={(e) => setAsked(String(new FormData(e.currentTarget).get("question") ?? ""))} className="flex gap-2">
        {hidden}
        <label htmlFor="ask-q" className="sr-only">Ask your hub a question</label>
        <input id="ask-q" name="question" maxLength={300} autoComplete="off" placeholder="Ask about your jobs, replies, portfolio…" className="field flex-1" />
        <button className="btn btn-primary" disabled={pending}>{pending ? "…" : "Ask"}</button>
      </form>

      <div className="rounded-2xl bg-[var(--glass)] p-3 text-xs text-[var(--muted)]">
        <label className="flex items-center justify-between gap-3">
          <span>
            <span className="font-medium text-[var(--foreground)]">{claude ? "✨ Claude answers" : "🏠 Staying on this Mac"}</span>
            <span className="block">{claude ? "Sends a summary of your search to Anthropic." : "Nothing leaves your computer."}</span>
          </span>
          <input type="checkbox" role="switch" checked={claude} onChange={(e) => setClaude(e.target.checked)} className="size-5 accent-[var(--accent)]" aria-label="Use Claude" />
        </label>
        <details className="mt-2">
          <summary className="cursor-pointer">What gets sent?</summary>
          <p className="mt-1">Job titles, companies, stages and apply dates, email subjects, match scores, and portfolio and LinkedIn totals. Never your contact details, notes, links, resumes, or profile values. Each answer shows the exact data it used.</p>
        </details>
      </div>
    </div>
  );
}
