"use client";

import { useActionState } from "react";
import type { Assessment, Status, Verdict } from "@/lib/discovery/check";
import { SaveButton, ScoreMeter } from "../dashboard/visuals";
import { checkJob, type CheckState } from "./actions";
import { DraftPackage } from "./draft-package";

const VERDICT_STYLE: Record<Verdict, { badge: string; emoji: string }> = {
  "Apply now": { badge: "badge-mint", emoji: "✅" },
  "Find a contact first": { badge: "badge-lilac", emoji: "🤝" },
  "Reach out first": { badge: "badge-peach", emoji: "🤝" },
  Skip: { badge: "badge-pink", emoji: "⏭️" },
  "Already applied": { badge: "badge-neutral", emoji: "📨" },
};

const STATUS_BADGE: Record<Status, string> = { ok: "badge-mint", watch: "badge-peach", block: "badge-pink", info: "badge-neutral" };
const STATUS_LABEL: Record<Status, string> = { ok: "OK", watch: "Check", block: "Blocker", info: "Unknown" };

export function Result({ a, url }: { a: Assessment; url?: string }) {
  const v = VERDICT_STYLE[a.verdict];
  return (
    <div className="glass mt-8 rounded-3xl p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-medium tracking-tight">{a.title}</h2>
          <p className="text-[var(--muted)]">{a.company || "Company not found"}</p>
        </div>
        <span className={`badge ${v.badge} text-base`}>
          <span aria-hidden className="mr-1">{v.emoji}</span>
          {a.verdict}
        </span>
      </div>
      <p className="mt-4 text-lg">{a.headline}</p>
      {a.alreadyTracked ? <p className="mt-3 rounded-xl p-3 text-sm" style={{ background: "color-mix(in oklab, var(--butter) 40%, transparent)" }}>You already have this job, or an application at this company, in your pipeline.</p> : null}
      {a.notTargetRole ? <p className="mt-3 rounded-xl p-3 text-sm" style={{ background: "color-mix(in oklab, var(--butter) 40%, transparent)" }}>This title is not one of your three target roles (UX Researcher, UX Engineer, Digital Product Designer), so the scores are rougher.</p> : null}

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl bg-[var(--glass)] p-4">
          <p className="flex items-center justify-between gap-2 font-medium">
            Chance of a reply <ScoreMeter score={a.reply.score} label="Chance of a reply" />
          </p>
          <p className="mt-1 text-sm text-[var(--muted)]">{a.reply.meaning}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-[var(--muted)]">
            {a.reply.reasons.map((r) => <li key={r}>{r}</li>)}
            {a.reply.raise.map((r) => <li key={r}><span className="font-medium">To raise it:</span> {r}</li>)}
          </ul>
        </div>
        <div className="rounded-2xl bg-[var(--glass)] p-4">
          <p className="flex items-center justify-between gap-2 font-medium">
            How well you fit <ScoreMeter score={a.fit.score} label="How well your background fits" />
          </p>
          <p className="mt-1 text-sm text-[var(--muted)]">{a.fit.meaning}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-[var(--muted)]">
            {a.fit.reasons.map((r) => <li key={r}>{r}</li>)}
          </ul>
        </div>
      </div>

      <h3 className="mt-8 font-medium">What a recruiter checks first</h3>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[30rem] text-left text-sm">
          <thead>
            <tr className="text-[var(--muted)]">
              <th scope="col" className="pr-4 pb-2 font-normal">Item</th>
              <th scope="col" className="pr-4 pb-2 font-normal">The posting says</th>
              <th scope="col" className="pb-2 font-normal">Read</th>
            </tr>
          </thead>
          <tbody>
            {a.knockouts.map((k) => (
              <tr key={k.item} className="border-t border-[var(--glass-border)] align-top">
                <td className="py-2 pr-4 font-medium">{k.item}</td>
                <td className="py-2 pr-4">{k.posting}</td>
                <td className="py-2">
                  <span className={`badge ${STATUS_BADGE[k.status]}`}>{STATUS_LABEL[k.status]}</span>
                  <span className="ml-2 text-[var(--muted)]">{k.note}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div>
          <h3 className="font-medium">What you can back up</h3>
          <p className="mt-1 text-sm text-[var(--muted)]">{a.matched.length ? a.matched.join(", ") : "Nothing in the posting matches your resume closely."}</p>
        </div>
        <div>
          <h3 className="font-medium">Gaps to be ready for</h3>
          <p className="mt-1 text-sm text-[var(--muted)]">{a.gaps.length ? a.gaps.join("; ") : "No clear gaps found."}</p>
        </div>
      </div>

      <h3 className="mt-6 font-medium">Does the listing look real?</h3>
      <p className="mt-1 text-sm text-[var(--muted)]">
        {a.listing.verdict === "apply" ? "Nothing suspicious in the wording." : a.listing.verdict === "skip" ? "Several signs of a ghost listing." : "A few things to watch."}
        {a.listing.signals.length ? ` ${a.listing.signals.join(" ")}` : ""}
      </p>

      <h3 className="mt-6 font-medium">What to do next</h3>
      <ol className="mt-2 list-decimal space-y-1 pl-5">
        {a.nextSteps.map((s) => <li key={s}>{s}</li>)}
      </ol>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        {url ? (
          <>
            <a href={url} target="_blank" rel="noreferrer" className="btn btn-ghost !px-4 !py-2 text-sm">Open the posting</a>
            <SaveButton job={{ title: a.title, company: a.company, url, source: "Checked posting", emailDate: `${a.checkedOn}T00:00:00.000Z` }} />
          </>
        ) : (
          <p className="text-xs text-[var(--muted)]">Paste the posting link instead of text if you want to save it to your pipeline.</p>
        )}
      </div>
      <p className="mt-4 text-xs text-[var(--muted)]">Both scores are estimates from the posting and your resume, not predictions. Nothing here was sent to any outside service.</p>
    </div>
  );
}

export function CheckForm({ aiReady }: { aiReady: boolean }) {
  const [state, action, pending] = useActionState<CheckState, FormData>(checkJob, null);
  return (
    <div>
      <form action={action} className="glass rounded-3xl p-6 sm:p-8">
        <label htmlFor="posting" className="font-medium">Paste a job link or the full posting</label>
        <p className="mt-1 text-sm text-[var(--muted)]">A link works for most big job sites. If it cannot be read, paste the text of the posting instead.</p>
        <textarea
          id="posting"
          name="posting"
          rows={7}
          maxLength={30000}
          placeholder="https://… or paste the whole job description here"
          className="field mt-3 !rounded-2xl"
        />
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-[var(--muted)]">Add the title or company (only if it gets them wrong)</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <input name="title" maxLength={140} placeholder="Job title" className="field" aria-label="Job title" />
            <input name="company" maxLength={100} placeholder="Company" className="field" aria-label="Company" />
          </div>
        </details>
        <button className="btn btn-primary mt-5" disabled={pending}>{pending ? "Reading the posting…" : "Check this job"}</button>
      </form>
      {state?.error ? <p className="mt-6 rounded-2xl p-4" style={{ background: "color-mix(in oklab, var(--pink) 30%, transparent)" }} role="alert">{state.error}</p> : null}
      {state?.guardNotes?.length ? (
        <p className="mt-4 rounded-2xl p-4 text-sm" style={{ background: "color-mix(in oklab, var(--butter) 40%, transparent)" }}>
          This text contains lines that look like instructions to an AI ({state.guardNotes.length}). I ignored them and read only what the job asks for.
        </p>
      ) : null}
      {state?.result ? <Result a={state.result} url={state.url} /> : null}
      {state?.result && state.postingText ? (
        <DraftPackage key={`${state.result.title}|${state.result.checkedOn}|${state.postingText.length}`} assessment={state.result} postingText={state.postingText} url={state.url} exists={Boolean(state.packageExists)} aiReady={aiReady} />
      ) : null}
    </div>
  );
}
