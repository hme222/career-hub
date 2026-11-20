"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { parseBlocks } from "@/lib/text/blocks";
import { askHub, type AskState, type SearchResult } from "./ask-actions";

const STARTERS: { emoji: string; text: string; tone: string }[] = [
  { emoji: "📋", text: "Where do my applications stand?", tone: "var(--sky)" },
  { emoji: "🎯", text: "What are my best matches?", tone: "var(--mint)" },
  { emoji: "📬", text: "Who has replied?", tone: "var(--pink)" },
  { emoji: "👀", text: "How is my portfolio doing?", tone: "var(--lilac)" },
  { emoji: "📝", text: "What is missing from my profile?", tone: "#ffc7a8" },
];

export type Turn = NonNullable<AskState>;

/** **bold**, `code` and [text](https://link) only; everything else stays plain text, and a link must be http(s). */
function Inline({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/).map((p, i) => {
        if (p.startsWith("**")) return <strong key={i}><Inline text={p.slice(2, -2)} /></strong>;
        if (p.startsWith("`")) return <code key={i} className="rounded bg-[var(--glass)] px-1">{p.slice(1, -1)}</code>;
        const link = p.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
        if (link) return <a key={i} href={link[2]} target="_blank" rel="noreferrer" className="underline">{link[1]}</a>;
        return <span key={i}>{p}</span>;
      })}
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

const KIND_BADGE: Record<string, { label: string; badge: string }> = {
  job: { label: "Job posting", badge: "badge-lilac" },
  pipeline: { label: "Pipeline", badge: "badge-neutral" },
  program: { label: "Program", badge: "badge-mint" },
  chat: { label: "Saved chat", badge: "badge-neutral" },
  mail: { label: "Email", badge: "badge-peach" },
};
const PIPS = { strong: 3, good: 2, possible: 1 } as const;
const STRENGTH_LABEL = { strong: "Strong match", good: "Good match", possible: "Possible match" } as const;

/** Search matches as cards: what kind of thing it is, its title, how strong the match is, and the words that matched. */
function ResultCards({ results }: { results: SearchResult[] }) {
  return (
    <ul className="grid gap-2">
      {results.map((r, i) => {
        const k = KIND_BADGE[r.kind] ?? KIND_BADGE.job;
        return (
          <li key={i} className="rounded-xl border border-[var(--glass-border)] bg-[var(--background)]/60 p-3">
            <div className="flex items-start justify-between gap-3">
              <span className="min-w-0">
                {r.url ? <a href={r.url} target="_blank" rel="noreferrer" className="font-medium leading-snug hover:underline">{r.title}</a> : <span className="font-medium leading-snug">{r.title}</span>}
                {r.sub ? <span className="block text-xs text-[var(--muted)]">{r.sub}</span> : null}
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1.5">
                <span className={`badge ${k.badge} !text-[0.7rem]`}>{k.label}</span>
                <span role="img" aria-label={STRENGTH_LABEL[r.strength]} title={STRENGTH_LABEL[r.strength]} className="flex gap-0.5">
                  {[1, 2, 3].map((n) => (
                    <span key={n} aria-hidden className="h-1.5 w-3.5 rounded-full" style={{ background: n <= PIPS[r.strength] ? "var(--accent)" : "color-mix(in oklab, var(--foreground) 14%, transparent)" }} />
                  ))}
                </span>
              </span>
            </div>
            {r.terms.length ? (
              <p className="mt-2 flex flex-wrap gap-1.5">
                {r.terms.map((t) => <span key={t} className="rounded-full bg-[var(--glass)] px-2 py-0.5 text-[0.7rem] text-[var(--muted)]">{t}</span>)}
              </p>
            ) : null}
          </li>
        );
      })}
    </ul>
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
        <div className="rounded-2xl rounded-tl-md border border-[var(--glass-border)] bg-[var(--glass)] p-4 shadow-sm">
          {t.note ? <p className="mb-2 rounded-lg p-2 text-xs" style={{ background: "color-mix(in oklab, var(--butter) 40%, transparent)" }}>{t.note}</p> : null}
          {t.results?.length ? (
            <div className="space-y-3">
              {t.lines.filter((l) => !l.startsWith("- ")).slice(0, 1).map((l, i) => <Rich key={i} text={l} />)}
              <ResultCards results={t.results} />
              {t.lines.filter((l) => !l.startsWith("- ")).slice(1).map((l, i) => <Rich key={i} text={l} />)}
            </div>
          ) : (
            <Rich text={text} />
          )}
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
  const field = useRef<HTMLInputElement>(null);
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
            <p className="mt-1 text-sm text-[var(--muted)]">I read your jobs, replies, matches, and traffic. Start a question with &ldquo;search:&rdquo; to look through your postings, pipeline, programs, notes, saved chats and mail by meaning. I cannot send or change anything. Chats are saved on this Mac under History.</p>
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
        <input id="ask-q" ref={field} name="question" maxLength={300} autoComplete="off" placeholder="Ask, or search: remote healthcare research" className="field flex-1" />
        <button
          type="button"
          className="btn btn-ghost !px-3"
          title="Search your jobs, programs, notes and mail by meaning"
          onClick={() => {
            const el = field.current;
            if (!el) return;
            if (!/^\s*search\b/i.test(el.value)) el.value = `search: ${el.value}`;
            el.focus();
            el.setSelectionRange(el.value.length, el.value.length);
          }}
        >
          <span aria-hidden>🔎</span> Search
        </button>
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
          <p className="mt-1">Job titles, companies, stages and apply dates, email subjects, match scores, and portfolio and LinkedIn totals. Never your contact details, notes, links, resumes, or profile values. Each answer shows the exact data it used. A search runs on this Mac; with Claude on, only the top job postings found (title, company, first lines) are sent for a short read, never your notes, chats or mail.</p>
        </details>
      </div>
    </div>
  );
}
