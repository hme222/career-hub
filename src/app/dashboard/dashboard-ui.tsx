import { SectionHeading } from "@/components/section-heading";
import { AskDock } from "./ask-dock";
import { STAGE_LABEL } from "@/lib/programs/types";
import { ProgramList, type ProgramView } from "./programs-ui";
import { Card, FamilyBadge, SaveButton, ScoreMeter, Section, Stamp, StageBar, StatTile } from "./visuals";
import { ReplyControl } from "./reply-control";
import { StageControl } from "./stage-control";
import { StageNoticeProvider } from "./stage-notice";
import { ADMISSIONS_NUDGE_DAYS, ADMISSIONS_QUIET_DAYS } from "@/lib/dashboard/admissions-rules";
import { attributionLine, freshness, visitShare } from "@/lib/dashboard/audience";
import { closedMissingReply, followUpsDue, funnel, paceSummary, repliesHeadline, replyTileNote, todayQueue, wasSent, type Funnel, type KeyDate } from "@/lib/dashboard/overview";
import { SideMenu, WithSideMenu, type SideMenuItem } from "@/components/side-menu";
import type { AdmissionsStatus, AdmissionsThread } from "@/lib/dashboard/admissions";
import type { GaMetric, GaReport } from "@/lib/dashboard/ga-report";
import type { Discovery, LinkedInMailStat, MailItem, MailStatus } from "@/lib/dashboard/gmail";
import { packetsNeedingYou } from "@/lib/packets/status";
import type { NeedsAnswer } from "@/lib/dashboard/answered";
import { DoneButton } from "./done-button";
import type { LinkedInExport } from "@/lib/dashboard/linkedin";
import type { PortfolioStats } from "@/lib/dashboard/vercel";
import { isLegacyAutoFollowUp } from "@/lib/jobs/constants";
import { jobKey } from "@/lib/jobs/job-key";
import { needsSignIn } from "@/lib/discovery/saved";
import type { PipelineRecord } from "@/lib/jobs/types";
import { adviceLine, rankListings, type Scored } from "@/lib/discovery/score";
import { mergeApplied, summarize, type LinkedInApplication } from "@/lib/dashboard/linkedin-applications";
import { byApplication, caseStudyShare, channels, insights, periodChange } from "@/lib/dashboard/portfolio-insight";
import { couldNotCheck, jobsForYouState, todayHeadline, todayState, type Source, type TodayState } from "@/lib/dashboard/sources";

export type Loaded<T> = { data?: T; error?: string; reauth?: boolean; staleAt?: string; staleReason?: string };

/** A 401 means Google rejected the sign-in, which reloading will not fix. */
export function staleNeedsReconnect(notes: string[]): boolean {
  return notes.some((n) => /\b401\b/.test(n));
}

/** One plain line per card that is showing its last good copy because the source did not answer. */
export function staleNotesFor(cards: [string, Loaded<unknown>][]): string[] {
  return cards.flatMap(([name, c]) => (c.staleAt ? [`${name}: showing the copy from ${new Date(c.staleAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}. ${c.staleReason ?? "The source did not answer."}`] : []));
}
export type PipelineData = { all: PipelineRecord[]; stale: PipelineRecord[] };

function Note({ children }: { children: React.ReactNode }) {
  return <p className="text-[var(--muted)]">{children}</p>;
}

/** A plain warning that a source could not be read, with a way to try again. */
function Incomplete({ note }: { note: string }) {
  return (
    <p className="rounded-xl p-3 text-sm" style={{ background: "color-mix(in oklab, var(--butter) 40%, transparent)" }}>
      {note} <a href="/dashboard" className="font-medium underline">Reload</a>
    </p>
  );
}

function Reconnect() {
  return (
    <a href="/api/auth/google" className="btn btn-primary mt-2 !px-4 !py-1.5 text-xs">
      Reconnect Google
    </a>
  );
}

function MailRow({ m }: { m: MailItem }) {
  return (
    <li className="py-2">
      <a
        href={`https://mail.google.com/mail/u/0/#all/${m.id}`}
        target="_blank"
        rel="noreferrer"
        className="font-medium hover:underline"
      >
        {m.company}: {m.subject}
      </a>
      <span className="ml-2 text-xs text-[var(--muted)]">{m.date.slice(0, 10)}</span>
    </li>
  );
}

function NeedsAnswerList({ needs }: { needs: NeedsAnswer }) {
  return (
    <>
      {needs.open.length ? (
        <ul className="divide-y divide-[var(--glass-border)]">
          {needs.open.map((m) => (
            <li key={m.threadId} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <a href={`https://mail.google.com/mail/u/0/#all/${m.id}`} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                  {m.company}: {m.subject}
                </a>
                <span className="ml-2 text-xs text-[var(--muted)]">{m.date.slice(0, 10)}</span>
              </span>
              <DoneButton threadId={m.threadId} seenAt={m.date} label={`${m.company}: ${m.subject}`} />
            </li>
          ))}
        </ul>
      ) : (
        <Note>Nothing waiting on you.</Note>
      )}
      {needs.hidden.length ? (
        <Fold label="Hidden" count={needs.hidden.length}>
          <ul className="divide-y divide-[var(--glass-border)]">
            {needs.hidden.map(({ m, reason }) => (
              <li key={m.threadId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <a href={`https://mail.google.com/mail/u/0/#all/${m.id}`} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                    {m.company}: {m.subject}
                  </a>
                  <span className="ml-2 text-xs text-[var(--muted)]">{m.date.slice(0, 10)}</span>
                  <span className="badge badge-neutral ml-2 text-xs">{reason === "replied" ? "You replied" : "Marked done"}</span>
                </span>
                {reason === "done" ? <DoneButton threadId={m.threadId} label={`${m.company}: ${m.subject}`} undo /> : null}
              </li>
            ))}
          </ul>
        </Fold>
      ) : null}
    </>
  );
}

function Fold({ label, count, children }: { label: string; count: number; children: React.ReactNode }) {
  return (
    <details className="mt-3">
      <summary className="cursor-pointer text-[var(--muted)]">
        {label} <span className="text-[var(--muted)]">({count})</span>
      </summary>
      <div className="mt-1">{children}</div>
    </details>
  );
}

type Unrated = "linkedin" | "unreadable" | "scoring";

const UNRATED_CHIP: Record<Unrated, string> = {
  linkedin: "Not rated · LinkedIn",
  unreadable: "Not rated · posting not readable",
  scoring: "Not rated · scoring didn't finish",
};

const UNRATED_NOTE: Record<Unrated, string> = {
  linkedin: "Not rated · LinkedIn: LinkedIn needs a sign-in, so those postings cannot be read here. Paste one into Check a job to rate it.",
  unreadable: "Not rated · posting not readable: the posting could not be read (it may have closed).",
  scoring: "Not rated · scoring didn't finish: scoring did not finish this time. Reload to try again.",
};

/** Columns on wide screens: job | chance of a reply | fit | stage. Rows stack on small screens. */
const JOB_GRID = "lg:grid lg:grid-cols-[minmax(0,1fr)_9.5rem_9.5rem_13rem] lg:items-center lg:gap-x-6";

function unratedOf(j: PipelineRecord, score: Scored | undefined, scoringFailed: boolean): Unrated | null {
  const saved = j.stage === "saved" || j.stage === "fit-checked";
  if (!saved || score) return null;
  return needsSignIn(j.postingUrl) ? "linkedin" : scoringFailed ? "scoring" : "unreadable";
}

function JobRow({ j, score, unrated, today }: { j: PipelineRecord; score?: Scored; unrated: Unrated | null; today: string }) {
  const followUp = j.nextFollowUp && !isLegacyAutoFollowUp(j) && ["applied", "replied", "interview", "offer"].includes(j.stage) ? j.nextFollowUp : null;
  return (
    <li id={`job-${j.id}`} className={`scroll-mt-28 py-3 ${JOB_GRID}`}>
      <div className="min-w-0">
        <a href={j.postingUrl} target="_blank" rel="noreferrer" className="font-medium hover:underline">
          {j.title}
        </a>
        <p className="text-xs text-[var(--muted)]">
          {j.company}
          {j.appliedOn ? ` · applied ${j.appliedOn}` : ""}
          {j.referralStatus === "referred" ? " · referral" : ""}
          {followUp ? (followUp <= today ? ` · follow-up due ${followUp}` : ` · follow up ${followUp}`) : ""}
          {j.repliedOn && j.stage !== "closed" ? ` · replied ${j.repliedOn}` : ""}
        </p>
        {j.stage === "closed" && wasSent(j) ? <ReplyControl id={j.id} title={j.title} repliedOn={j.repliedOn} appliedOn={j.appliedOn} today={today} /> : null}
        {score?.blockReason && (j.stage === "saved" || j.stage === "fit-checked") ? <p className="text-xs">{score.blockReason}</p> : null}
      </div>
      {score ? (
        <>
          <div className="mt-1.5 flex items-center gap-2 text-xs lg:mt-0">
            <span aria-hidden className="text-[var(--muted)] lg:hidden">Reply</span>
            <ScoreMeter score={score.score} label="Chance of a reply" />
          </div>
          <div className="mt-1 flex items-center gap-2 text-xs lg:mt-0">
            <span aria-hidden className="text-[var(--muted)] lg:hidden">Fit</span>
            <ScoreMeter score={score.fit} label="How well your background fits" />
          </div>
        </>
      ) : unrated ? (
        <div className="mt-1.5 lg:col-span-2 lg:mt-0">
          <span className="badge badge-neutral text-xs">{UNRATED_CHIP[unrated]}</span>
        </div>
      ) : (
        <div className="hidden lg:col-span-2 lg:block" aria-hidden />
      )}
      <div className="mt-2 flex lg:mt-0 lg:justify-end">
        <StageControl id={j.id} stage={j.stage} title={j.title} />
      </div>
    </li>
  );
}

function JobGroup({ title, jobs, scores, scoringFailed, today, open = true }: { title: string; jobs: PipelineRecord[]; scores: Map<string, Scored>; scoringFailed: boolean; today: string; open?: boolean }) {
  if (!jobs.length) return null;
  return (
    <details open={open} className="mt-6 first:mt-4">
      <summary className="cursor-pointer">
        <h3 className="inline font-medium">
          {title} <span className="font-normal text-[var(--muted)]">({jobs.length})</span>
        </h3>
      </summary>
      <div aria-hidden className={`mt-2 hidden border-b border-[var(--glass-border)] pb-1 text-xs text-[var(--muted)] ${JOB_GRID}`}>
        <span>Job</span>
        <span>Chance of a reply</span>
        <span>How well you fit</span>
        <span className="text-right">Stage</span>
      </div>
      <ul className="divide-y divide-[var(--glass-border)]">
        {jobs.map((j) => {
          const score = scores.get(j.postingUrl);
          return <JobRow key={j.id} j={j} score={score} unrated={unratedOf(j, score, scoringFailed)} today={today} />;
        })}
      </ul>
    </details>
  );
}

/**
 * Every tracked job in one full-width list, grouped by where it stands: jobs that heard back, then
 * applications waiting on an answer (the ones to follow up on), then saved jobs, then closed ones.
 */
function Jobs({ all, scores, scoringFailed, pipelineFailed, today }: { all: PipelineRecord[]; scores: Map<string, Scored>; scoringFailed: boolean; pipelineFailed: boolean; today: string }) {
  if (pipelineFailed) return <Incomplete note={couldNotCheck(["pipeline"]) ?? ""} />;
  if (!all.length) return <Note>No jobs tracked yet. Save one from the matches, or add it through the career-hub tools.</Note>;
  const newestApplied = (a: PipelineRecord, b: PipelineRecord) => (b.appliedOn ?? "").localeCompare(a.appliedOn ?? "");
  const heard = ["offer", "interview", "replied"];
  const answered = all.filter((j) => heard.includes(j.stage)).toSorted((a, b) => heard.indexOf(a.stage) - heard.indexOf(b.stage) || newestApplied(a, b));
  const applied = all.filter((j) => j.stage === "applied").toSorted(newestApplied);
  const savedAll = all.filter((j) => j.stage === "saved" || j.stage === "fit-checked").toSorted((a, b) => Number(a.stage === "saved") - Number(b.stage === "saved"));
  // Jobs with no scores (LinkedIn postings that need a sign-in, unreadable ones) sit in their own folded group, so the scored ones are not buried.
  const isUnrated = (j: PipelineRecord) => unratedOf(j, scores.get(j.postingUrl), scoringFailed) !== null;
  const saved = savedAll.filter((j) => !isUnrated(j));
  const savedUnrated = savedAll.filter(isUnrated);
  const closed = all.filter((j) => j.stage === "closed");
  const missingReply = closedMissingReply(all).length;
  const kinds = new Set(savedAll.map((j) => unratedOf(j, scores.get(j.postingUrl), scoringFailed)).filter((k): k is Unrated => k !== null));
  const group = { scores, scoringFailed, today };
  return (
    <>
      <StageBar jobs={all} />
      {kinds.size ? (
        <ul className="mt-4 space-y-1 text-xs text-[var(--muted)]">
          {(["linkedin", "unreadable", "scoring"] as const).filter((k) => kinds.has(k)).map((k) => <li key={k}>{UNRATED_NOTE[k]}</li>)}
        </ul>
      ) : null}
      <JobGroup title="Heard back" jobs={answered} {...group} />
      <JobGroup title="Applied, waiting" jobs={applied} {...group} />
      <JobGroup title="Saved, with scores" jobs={saved} {...group} />
      <JobGroup title="Saved, not scored" jobs={savedUnrated} {...group} open={false} />
      {missingReply ? (
        <p className="mt-6 text-xs text-[var(--muted)]">
          {missingReply} closed {missingReply === 1 ? "application has" : "applications have"} no reply date. If a person wrote back before one closed, open Closed below and add the date so the reply rate counts it. Leave it empty when nobody replied.
        </p>
      ) : null}
      <JobGroup title="Closed (rejected, filled, or no reply)" jobs={closed} {...group} open={false} />
    </>
  );
}

/** "Replies from email" as one full-width line of counts, with each kind of mail one click away. */
function RepliesStrip({ mail, checkedAt, newestMail }: { mail: Loaded<MailItem[]>; checkedAt: string; newestMail?: string }) {
  const items = (mail.data ?? []).toSorted((a, b) => b.date.localeCompare(a.date));
  const by = (...st: MailStatus[]) => items.filter((m) => st.includes(m.status));
  const waiting = by("applied");
  const rejected = by("rejected");
  const other = by("other");
  const hidden = by("noise").length;
  const list = (ms: MailItem[]) => <ul className="divide-y divide-[var(--glass-border)]">{ms.map((m) => <MailRow key={m.id} m={m} />)}</ul>;
  return (
    <section aria-labelledby="replies-h" className="glass rounded-3xl px-6 py-4 sm:px-8">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 id="replies-h" className="font-display text-lg font-medium tracking-tight">
          <span aria-hidden className="mr-2">📬</span>Replies from email
        </h2>
        <p className="text-sm text-[var(--muted)]">
          {mail.error
            ? `Gmail: ${mail.error}`
            : items.length
              ? `${waiting.length} waiting · ${rejected.length} rejected · ${other.length} other${hidden ? ` · ${hidden} newsletters and event emails hidden` : ""}`
              : "No job-related mail in the last 60 days."}
        </p>
        <Stamp items={[["Checked", checkedAt], ["Newest email", newestMail]]} />
      </div>
      {items.length ? (
        <div className="flex flex-wrap gap-x-6 text-sm">
          {waiting.length ? <Fold label="Waiting on a reply" count={waiting.length}>{list(waiting)}</Fold> : null}
          {rejected.length ? <Fold label="Rejections" count={rejected.length}>{list(rejected)}</Fold> : null}
          {other.length ? <Fold label="Other mail" count={other.length}>{list(other)}</Fold> : null}
        </div>
      ) : null}
    </section>
  );
}

const FAMILIES = ["UX Researcher", "UX Engineer", "Digital Product Designer", "Bridge role"] as const;

function host(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** Up to three roles worth acting on, with their scores, under Today. The full list stays in Jobs for you. */
function BestNext({ ranked }: { ranked: DashboardProps["ranked"] }) {
  if (!ranked || ranked.fallback || ranked.best.length === 0) return null;
  const top = ranked.best.slice(0, 3);
  return (
    <section aria-label="Best next steps" className="glass rounded-3xl p-5 sm:p-6" data-testid="best-next">
      <h2 className="font-display text-lg font-medium tracking-tight"><span aria-hidden="true" className="mr-2">🎯</span>Best next steps</h2>
      <ul className="mt-3 divide-y divide-[var(--glass-border)]">
        {top.map((j) => (
          <li key={j.url} className="py-2">
            <a href={j.url} target="_blank" rel="noreferrer" className="font-medium hover:underline">{j.title}</a>
            <span className="text-[var(--muted)]"> · {j.company || "Company not listed"} · reply {j.score}/5 · fit {j.fit}/5</span>
            <p className="text-sm text-[var(--muted)]">{j.next}.</p>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm"><a href="#matches" className="underline">See all {ranked.best.length} in Jobs for you</a></p>
    </section>
  );
}

function ScoredRow({ j }: { j: Scored }) {
  return (
    <li className="py-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <a href={j.url} target="_blank" rel="noreferrer" className="text-base font-medium hover:underline">
            {j.title}
          </a>
          <p className="text-[var(--muted)]">{j.company || "Company not listed"}</p>
        </div>
        <div className="flex flex-col items-end gap-1.5 text-xs">
          <span className="flex items-center gap-2">
            Chance of a reply <ScoreMeter score={j.score} label="Chance of a reply" />
          </span>
          <span className="flex items-center gap-2 text-[var(--muted)]">
            How well you fit <ScoreMeter score={j.fit} label="How well your background fits" />
          </span>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <FamilyBadge family={j.family} />
        <span className="text-xs text-[var(--muted)]">
          {j.source} · {j.emailDate.slice(0, 10)} · {host(j.url)}
          {j.pay ? ` · ${j.pay}` : ""}
        </span>
      </div>
      <p className="mt-2">
        <span className="font-medium">{j.next}.</span> <span className="text-[var(--muted)]">{adviceLine(j)}</span>
      </p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <details className="min-w-0 flex-1">
          <summary className="cursor-pointer text-xs text-[var(--muted)]">Why these scores</summary>
          <p className="mt-2 text-xs font-medium">Chance of a reply</p>
          <p className="mt-1 text-[var(--muted)]">{j.meaning}</p>
          <ul className="mt-1 list-disc pl-5 text-[var(--muted)]">
            {j.reasons.map((r) => <li key={r}>{r}</li>)}
            {j.raise.map((r) => <li key={r}><span className="font-medium">To raise it:</span> {r}</li>)}
          </ul>
          <p className="mt-3 text-xs font-medium">
            How well your background fits{" "}
            <span className="font-normal text-[var(--muted)]">({j.fitBasis === "posting" ? "read from the posting" : "from the title only"})</span>
          </p>
          <p className="mt-1 text-[var(--muted)]">{j.fitMeaning}</p>
          <ul className="mt-1 list-disc pl-5 text-[var(--muted)]">
            {j.fitReasons.map((r) => <li key={r}>{r}</li>)}
          </ul>
        </details>
        <SaveButton job={j} />
      </div>
    </li>
  );
}

/** Found jobs when scoring did not finish: listed plainly, newest first, so nothing found is hidden. */
function UnscoredJobs({ d, note, tracked }: { d: Discovery; note: string; tracked: Set<string> }) {
  const rows = d.jobs.toSorted((a, b) => b.emailDate.localeCompare(a.emailDate));
  return (
    <>
      <Incomplete note={note} />
      <p className="mt-3 text-[var(--muted)]">{rows.length} job{rows.length === 1 ? "" : "s"} found in your newsletters and alerts.</p>
      <ul className="mt-2 divide-y divide-[var(--glass-border)]">
        {rows.slice(0, 40).map((j) => (
          <li key={j.url} className="flex items-start justify-between gap-3 py-2">
            <span className="min-w-0">
              <a href={j.url} target="_blank" rel="noreferrer" className="font-medium hover:underline">{j.title}</a>
              <span className="text-[var(--muted)]"> · {j.company || "Company not listed"}</span>
              <br />
              <span className="text-xs text-[var(--muted)]">
                {j.employment === "interim" ? "Interim · " : ""}{j.family} · {j.source} · {j.emailDate.slice(0, 10)} · {host(j.url)}{j.pay ? ` · ${j.pay}` : ""}
              </span>
            </span>
            {tracked.has(jobKey({ company: j.company, title: j.title, url: j.url })) ? <span className="badge badge-mint">In pipeline</span> : <SaveButton job={j} />}
          </li>
        ))}
      </ul>
      {rows.length > 40 ? <p className="py-2 text-xs text-[var(--muted)]">Showing the newest 40 of {rows.length}.</p> : null}
    </>
  );
}

function NewJobs({ jobs, ranked, tracked, failures }: { jobs: Loaded<Discovery>; ranked: (ReturnType<typeof rankListings> & { postingsRead?: number; unread?: { title: string; company: string; url: string }[] }) | null; tracked: Set<string>; failures: Source[] }) {
  if (jobs.error) return <><Note>Job emails: {jobs.error}</Note>{jobs.reauth ? <Reconnect /> : null}</>;
  const d = jobs.data;
  const state = jobsForYouState({ found: d?.jobs.length ?? 0, ranked: Boolean(ranked), failures });
  if (!d || state.status === "none") return <Note>No matching jobs in your recent newsletters and alerts.</Note>;
  if (!ranked || state.status === "unscored") return <UnscoredJobs d={d} note={state.note ?? ""} tracked={tracked} />;
  const scoreOf = new Map(ranked.all.map((s) => [s.url, s]));
  return (
    <>
      <p className="text-[var(--muted)]">
        {ranked.all.filter((j) => j.employment === "full-time").length} full-time jobs{ranked.all.some((j) => j.employment === "interim") ? ` (and ${ranked.all.filter((j) => j.employment === "interim").length} contract or part-time)` : ""} in New York or remote US.
        {ranked.skipped ? ` ${ranked.skipped} hidden: already in your pipeline or you applied there.` : ""}
      </p>
      {ranked.all.some((j) => j.source === "UX Jobs board") ? (
        <p className="mt-1 text-xs text-[var(--muted)]">Includes roles from the <a href="https://jobs.uxjobs.io/" target="_blank" rel="noreferrer" className="underline">UX Jobs board</a>. Sourced by UX Jobs.</p>
      ) : null}
      {(() => {
        const signIn = (ranked.unread ?? []).filter((u) => needsSignIn(u.url));
        const unread = (ranked.unread ?? []).filter((u) => !needsSignIn(u.url));
        return (
          <>
            {signIn.length ? <p className="mt-2 text-xs text-[var(--muted)]">{signIn.length} saved LinkedIn job{signIn.length === 1 ? "" : "s"} cannot be rated: LinkedIn needs a sign-in. Paste a posting into Check a job to rate it. They stay in Your jobs.</p> : null}
            {unread.length ? (
              <Fold label="Left out because the posting could not be read (closed, or a site that needs JavaScript)" count={unread.length}>
                <ul className="divide-y divide-[var(--glass-border)]">
                  {unread.slice(0, 80).map((u) => (
                    <li key={u.url} className="py-2 text-sm">
                      <a href={u.url} target="_blank" rel="noreferrer" className="hover:underline">{u.title}</a>
                      <span className="text-[var(--muted)]"> · {u.company || "Company not listed"} · {host(u.url)}</span>
                    </li>
                  ))}
                </ul>
              </Fold>
            ) : null}
          </>
        );
      })()}
      <h3 className="mt-4 font-medium">
        {ranked.best.length === 0
          ? ranked.blocked.some((j) => j.score >= 3)
            ? "Nothing without a blocker scores 3 or higher right now"
            : "Nothing scores 3 or higher right now"
          : ranked.fallback
            ? "Nothing hits 4 yet. Nearest matches:"
            : "Worth applying to now"}
      </h3>
      {ranked.best.length ? <ul className="divide-y divide-[var(--glass-border)]">{ranked.best.slice(0, 5).map((j) => <ScoredRow key={j.url} j={j} />)}</ul> : null}
      {ranked.best.length > 5 ? (
        <Fold label="More matches" count={ranked.best.length - 5}>
          <ul className="divide-y divide-[var(--glass-border)]">{ranked.best.slice(5).map((j) => <ScoredRow key={j.url} j={j} />)}</ul>
        </Fold>
      ) : null}
      {!ranked.fallback && ranked.nearest.length ? (
        <>
          <h3 className="mt-6 font-medium">Next best</h3>
          <p className="text-xs text-[var(--muted)]">Not as strong a bet, but the best of the rest.</p>
          <ul className="divide-y divide-[var(--glass-border)]">{ranked.nearest.map((j) => <ScoredRow key={j.url} j={j} />)}</ul>
        </>
      ) : null}
      {ranked.blocked.length ? (
        <>
          <h3 className="mt-6 font-medium">Ruled out for now</h3>
          <p className="text-xs text-[var(--muted)]">Each one has a requirement that stops it, shown on its row.</p>
          <ul className="divide-y divide-[var(--glass-border)]">{ranked.blocked.slice(0, 8).map((j) => <ScoredRow key={j.url} j={j} />)}</ul>
          {ranked.blocked.length > 8 ? (
            <Fold label="More ruled out for now" count={ranked.blocked.length - 8}>
              <ul className="divide-y divide-[var(--glass-border)]">{ranked.blocked.slice(8).map((j) => <ScoredRow key={j.url} j={j} />)}</ul>
            </Fold>
          ) : null}
        </>
      ) : null}
      <p className="mt-3 text-xs text-[var(--muted)]">
        An estimate from the signals above, not a prediction. A cold application usually gets no human reply, so a 4 is rare and a 5 needs a referral.
        No outcome history yet, so the scores are not calibrated.
      </p>
      {ranked.interim.length ? (
        <Fold label="Contract or part-time options" count={ranked.interim.length}>
          <ul className="divide-y divide-[var(--glass-border)]">
            {ranked.interim.map((j) => (
              <li key={j.url} className="flex items-start justify-between gap-3 py-2">
                <span className="min-w-0">
                  <a href={j.url} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                    {j.title}
                  </a>
                  <span className="text-[var(--muted)]"> · {j.company || "Company not listed"}</span>
                  <br />
                  <span className="badge badge-peach mr-2">Interim</span>
                  <span className="text-xs text-[var(--muted)]">
                    {j.source} · {j.emailDate.slice(0, 10)} · {host(j.url)}{j.pay ? ` · ${j.pay}` : ""}
                  </span>
                </span>
                <SaveButton job={j} />
              </li>
            ))}
          </ul>
        </Fold>
      ) : null}
      {FAMILIES.map((f) => {
        const rows = d.jobs.filter((j) => j.family === f && scoreOf.has(j.url));
        if (!rows.length) return null;
        return (
          <Fold key={f} label={`Everything found: ${f}`} count={rows.length}>
            <ul className="divide-y divide-[var(--glass-border)]">
              {rows.slice(0, 25).map((j) => (
                <li key={j.url} className="flex items-start justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <a href={j.url} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                      {j.title}
                    </a>
                    <span className="text-[var(--muted)]"> · {j.company || "Company not listed"}</span>
                    <br />
                    <span className="text-xs text-[var(--muted)]">
                      {j.employment === "interim" ? "Interim · " : ""}{j.source} · {j.emailDate.slice(0, 10)} · {host(j.url)}{j.pay ? ` · ${j.pay}` : ""}
                    </span>
                    {scoreOf.get(j.url) ? (
                      <span className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                        <span className="flex items-center gap-1.5">Reply <ScoreMeter score={scoreOf.get(j.url)!.score} label="Chance of a reply" /></span>
                        <span className="flex items-center gap-1.5">Fit <ScoreMeter score={scoreOf.get(j.url)!.fit} label="How well your background fits" /></span>
                      </span>
                    ) : null}
                  </span>
                  {tracked.has(jobKey({ company: j.company, title: j.title, url: j.url })) ? (
                    <span className="badge badge-mint">In pipeline</span>
                  ) : (
                    <SaveButton job={j} />
                  )}
                </li>
              ))}
            </ul>
            {rows.length > 25 ? <p className="py-2 text-xs text-[var(--muted)]">Showing the newest 25 of {rows.length}.</p> : null}
          </Fold>
        );
      })}
      {d.suspicious ? (
        <p className="mt-3 text-xs text-[var(--muted)]">{d.suspicious} listing{d.suspicious === 1 ? "" : "s"} hidden because the text looked like instructions to an AI.</p>
      ) : null}
    </>
  );
}

function Bars({ rows, total }: { rows: { label: string; value: number }[]; total: number }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="flex justify-between gap-3">
            <span className="min-w-0 truncate">{r.label}</span>
            <span className="whitespace-nowrap text-[var(--muted)]">
              {r.value}{visitShare(r.value, total) === null ? (total ? ` of ${total}` : "") : ` · ${Math.round((r.value / total) * 100)}%`}
            </span>
          </div>
          <div aria-hidden className="mt-1 h-2 rounded-full bg-[var(--glass)]">
            <div className="h-2 rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: "var(--iri)" }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Kpi({ value, label, note }: { value: string; label: string; note: string }) {
  return (
    <div className="rounded-2xl bg-[var(--glass)] p-3">
      <p className="font-display text-3xl font-semibold leading-none tracking-tight">{value}</p>
      <p className="mt-1 text-sm font-medium">{label}</p>
      <p className="text-xs text-[var(--muted)]">{note}</p>
    </div>
  );
}

const shortDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** The short read of the audience section: one number, how much of it is traceable, and how old each source is. */
function AudienceGlance({ stats, gaDate, liDate, newestVisit, today }: { stats: Loaded<PortfolioStats> | null; gaDate?: string; liDate?: string; newestVisit?: string; today: string }) {
  const s = stats?.data;
  const fresh = freshness(
    [
      { name: "Vercel traffic", date: newestVisit, maxAgeDays: 2 },
      { name: "Google Analytics report", date: gaDate, maxAgeDays: 35 },
      { name: "LinkedIn analytics email", date: liDate, maxAgeDays: 45 },
    ],
    today,
  );
  const change = s ? periodChange(s.history, today) : null;
  const line = s ? attributionLine(s.paths, s.pageviews) : null;
  return (
    <div className="mb-4 rounded-lg border border-[var(--line)] p-4" data-testid="audience-glance">
      <p className="font-medium">At a glance</p>
      {s ? (
        <p className="mt-1">
          {s.visitors} visitors in the last 30 days
          {change?.visitors != null ? ` (${change.visitors >= 0 ? "up" : "down"} ${Math.abs(change.visitors)}% on the 30 days before)` : " (no earlier period to compare yet)"}.
        </p>
      ) : (
        <p className="mt-1 text-[var(--muted)]">No traffic numbers yet.</p>
      )}
      {line && <p className="text-[var(--muted)]">{line}</p>}
      <ul className="mt-2 space-y-0.5 text-[var(--muted)]">
        {fresh.map((f) => (
          <li key={f.name} className={f.stale ? "font-medium text-[var(--warn,#b45309)]" : undefined}>
            {f.text}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Portfolio({ stats, appliedOn, today }: { stats: Loaded<PortfolioStats> | null; appliedOn: string[]; today: string }) {
  if (!stats)
    return (
      <>
        <Note>Not connected yet. Your portfolio is hosted on Vercel, so visits can come from Vercel Web Analytics.</Note>
        <details className="mt-3">
          <summary className="cursor-pointer text-[var(--muted)]">How to connect it</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-[var(--muted)]">
            <li>In Vercel, open the portfolio project, go to Analytics, and turn on Web Analytics (plan limits may apply).</li>
            <li>Account Settings, then Tokens: create a token.</li>
            <li>Project Settings: copy the Project ID, and the Team ID if the project sits in a team.</li>
            <li>Paste them into .env.local as VERCEL_TOKEN, VERCEL_PROJECT_ID, and VERCEL_TEAM_ID, then restart the dev server.</li>
          </ol>
        </details>
      </>
    );
  if (stats.error) return <Note>Vercel: {stats.error}</Note>;
  const s = stats.data!;
  const notes = insights(s, appliedOn, today);
  const change = periodChange(s.history, today);
  const share = caseStudyShare(s.paths, s.pageviews);
  const max = Math.max(1, ...s.daily.map((d) => d.pageviews));
  const peak = s.daily.reduce((a, d) => (d.pageviews > a.pageviews ? d : a), s.daily[0]);
  const applied = new Set(appliedOn);
  const ch = channels(s.topReferrers);
  const arrow = (n: number | null) => (n === null ? "no comparison yet" : `${n >= 0 ? "▲" : "▼"} ${Math.abs(n)}% vs previous 30 days`);
  return (
    <>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Kpi value={String(s.visitors)} label="Visitors" note={arrow(change.visitors)} />
        <Kpi value={String(s.pageviews)} label="Page views" note={`${s.visitors ? (s.pageviews / s.visitors).toFixed(1) : "0"} per visitor`} />
        <Kpi value={`${Math.round(share * 100)}%`} label="Open a case study" note="share of all page views" />
      </div>

      <div className="mt-4 rounded-2xl p-4" style={{ background: "color-mix(in oklab, var(--butter) 28%, transparent)" }}>
        <p className="font-medium"><span aria-hidden className="mr-1">💡</span>What this tells you</p>
        <ul className="mt-2 list-disc space-y-1.5 pl-5">
          {notes.map((n) => <li key={n}>{n}</li>)}
        </ul>
      </div>

        </div>
        <div>
      <h3 className="font-medium">Views per day, last 30 days</h3>
      <div className="mt-2 flex h-40 items-end lg:h-48 gap-0.5" role="img" aria-label={`Daily page views over 30 days. Peak ${peak?.pageviews ?? 0} on ${peak ? shortDay(peak.day) : "n/a"}.`}>
        {s.daily.map((d) => (
          <div key={d.day} className="flex h-full flex-1 flex-col justify-end" title={`${d.day}: ${d.pageviews} views${applied.has(d.day) ? " (you applied)" : ""}`}>
            <div className="rounded-t" style={{ height: `${(d.pageviews / max) * 100}%`, minHeight: d.pageviews ? 2 : 0, background: "var(--accent)" }} />
          </div>
        ))}
      </div>
      <div aria-hidden className="mt-1 flex gap-0.5">
        {s.daily.map((d) => (
          <div key={d.day} className="flex flex-1 justify-center">
            {applied.has(d.day) ? <span className="size-1.5 rounded-full" style={{ background: "var(--pink)" }} /> : <span className="size-1.5" />}
          </div>
        ))}
      </div>
      <p className="mt-1 flex flex-wrap justify-between gap-2 text-xs text-[var(--muted)]">
        <span>{s.daily[0] ? shortDay(s.daily[0].day) : ""}</span>
        <span>Peak: {peak?.pageviews ?? 0} on {peak ? shortDay(peak.day) : "n/a"} · pink dots are days you applied</span>
        <span>{s.daily.at(-1) ? shortDay(s.daily.at(-1)!.day) : ""}</span>
      </p>

      <div className="mt-6 grid gap-5 sm:grid-cols-2">
        <div>
          <h3 className="mb-2 font-medium">Where they come from</h3>
          <Bars rows={ch.map((c) => ({ label: c.channel, value: c.pageviews }))} total={ch.reduce((a, c) => a + c.pageviews, 0)} />
        </div>
        <div>
          <h3 className="mb-2 font-medium">What they look at</h3>
          <Bars rows={s.topRoutes.map((r) => ({ label: r.label, value: r.pageviews }))} total={s.pageviews} />
        </div>
      </div>
      {(() => {
        const apps = byApplication(s.paths);
        return apps.length ? (
          <div className="mt-6">
            <h3 className="mb-2 font-medium">By application</h3>
            <Bars rows={apps.map((a) => ({ label: a.label, value: a.pageviews }))} total={apps.reduce((n, a) => n + a.pageviews, 0)} />
          </div>
        ) : (
          <details className="mt-6">
            <summary className="cursor-pointer text-[var(--muted)]">Track which application brings visitors</summary>
            <div className="mt-2 space-y-2 text-[var(--muted)]">
              <p>Vercel&apos;s free plan cannot read ?utm tags, so use a short path per application, such as hillaryesposito.com/r/brigit. The portfolio has a /r/company route that shows the home page (added in the portfolio code; it counts once it is deployed).</p>
              <p>Then this section lists views per application. Open a /r/ link yourself and check it shows your home page before putting one on a resume.</p>
            </div>
          </details>
        );
      })()}
        </div>
      </div>
      <p className="mt-4 text-xs text-[var(--muted)]">
        Visitors adds up each day&apos;s unique visitors, so a return visit on another day counts again. Vercel&apos;s free plan returns 31 days; this Mac saves each day so history builds over time ({s.history.length} saved).
      </p>
    </>
  );
}

const GA_LABELS = [
  ["activeUsers", "Active users"],
  ["newUsers", "New users"],
  ["avgEngagement", "Avg engagement time"],
  ["events", "Events"],
] as const;

function GaReports({ reports }: { reports: Loaded<GaReport[]> }) {
  const list = reports.data ?? [];
  const latest = list[0];
  if (!latest) return <Note>{reports.error ? `Google Analytics emails: ${reports.error}` : "No Google Analytics report emails in the last 180 days."}</Note>;
  const stated = GA_LABELS.flatMap(([key, label]) => (latest.metrics[key] ? [[label, latest.metrics[key] as GaMetric] as const] : []));
  return (
    <>
      <p className="text-sm text-[var(--muted)]">
        {latest.period ? `Report for ${latest.period}` : "Latest report"} · email from {latest.date.slice(0, 10)}
      </p>
      {stated.length ? (
        <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {stated.map(([label, m]) => (
            <div key={label}>
              <dt className="text-xs text-[var(--muted)]">{label}</dt>
              <dd className="font-display text-2xl font-semibold leading-tight tracking-tight">{m.value}</dd>
              <dd className="text-xs text-[var(--muted)]">{m.change ? `${m.change} vs previous period, per Google` : "Change not stated"}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <Note>This report email did not state the headline figures.</Note>
      )}
      {latest.pages.length ? (
        <table className="mt-4 w-full text-left text-sm">
          <caption className="sr-only">Pages in the latest Google Analytics report</caption>
          <thead className="text-xs text-[var(--muted)]">
            <tr>
              <th scope="col" className="py-1 pr-3 font-normal">Page</th>
              <th scope="col" className="py-1 pr-3 text-right font-normal">Views</th>
              <th scope="col" className="py-1 pr-3 text-right font-normal">Active users</th>
              <th scope="col" className="py-1 text-right font-normal">Bounce rate</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--glass-border)]">
            {latest.pages.map((p, i) => (
              <tr key={`${i}-${p.title}`}>
                <th scope="row" className="py-1.5 pr-3 font-normal">{p.title}</th>
                <td className="py-1.5 pr-3 text-right tabular-nums">{p.views.toLocaleString()}</td>
                <td className="py-1.5 pr-3 text-right tabular-nums">{p.activeUsers.toLocaleString()}</td>
                <td className="py-1.5 text-right tabular-nums">{p.bounceRate}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {list.length > 1 ? (
        <ul className="mt-3 text-xs text-[var(--muted)]">
          {list.slice(1, 13).map((r) => (
            <li key={r.id}>
              {r.period ?? r.date.slice(0, 10)}: {r.metrics.activeUsers ? `${r.metrics.activeUsers.value} active users` : "active users not stated"}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-3 text-xs text-[var(--muted)]">Google sends only its top pages by email, so this is not the full list. Google Analytics and Vercel count visits differently and their numbers will not match.</p>
    </>
  );
}

function LinkedInApplications({ apps, today }: { apps: LinkedInApplication[]; today: string }) {
  const s = summarize(apps, today);
  const max = Math.max(1, ...s.months.map((m) => m.count));
  const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
  return (
    <div className="mb-8">
      <div className="grid grid-cols-3 gap-3">
        <Kpi value={String(s.total)} label="Applications" note="tracked, all time" />
        <Kpi value={String(s.thisYear)} label="This year" note={s.lastApplied ? `latest ${s.lastApplied}` : ""} />
        <Kpi value={String(s.last90)} label="Last 90 days" note="tracked" />
      </div>
      <p className="mt-5 text-sm font-medium">Applications per month, last 12 months</p>
      <div className="mt-2 flex h-24 items-end gap-1" role="img" aria-label={`Applications per month: ${s.months.map((m) => `${monthLabel(m.month)} ${m.count}`).join(", ")}`}>
        {s.months.map((m) => (
          <div key={m.month} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
            <span className="text-[10px] text-[var(--muted)]">{m.count || ""}</span>
            <div className="w-full rounded-t" style={{ height: `${(m.count / max) * 70}%`, minHeight: m.count ? 3 : 0, background: "var(--accent)" }} />
          </div>
        ))}
      </div>
      <div aria-hidden className="mt-1 flex gap-1 text-[10px] text-[var(--muted)]">
        {s.months.map((m) => <span key={m.month} className="flex-1 text-center">{monthLabel(m.month)}</span>)}
      </div>
      <p className="mt-3 text-xs text-[var(--muted)]">
        This is effort, not results. It combines your LinkedIn export (a snapshot from the day you imported it) with the jobs you marked applied in your pipeline, so company-site applications count too. The export has no replies.
      </p>
    </div>
  );
}

function LinkedIn({ data, mail, apps, today }: { data: LinkedInExport | null; mail: Loaded<LinkedInMailStat[]>; apps: LinkedInApplication[] | null; today: string }) {
  const stats = mail.data ?? [];
  const latest = stats[0];
  return (
    <>
      {apps ? <LinkedInApplications apps={apps} today={today} /> : null}
      {latest ? (
        <>
          <p className="font-display text-4xl font-semibold leading-none tracking-tight">{latest.value.toLocaleString()}</p>
          <p className="mt-1 text-sm">
            {latest.label} <span className="text-[var(--muted)]">· LinkedIn email from {latest.date.slice(0, 10)}</span>
          </p>
          {stats.length > 1 ? (
            <ul className="mt-2 text-xs text-[var(--muted)]">
              {stats.slice(1, 6).map((s) => (
                <li key={s.id}>{s.date.slice(0, 10)}: {s.value.toLocaleString()} {s.label}</li>
              ))}
            </ul>
          ) : null}
        </>
      ) : (
        <Note>{mail.error ? `LinkedIn emails: ${mail.error}` : "No LinkedIn analytics emails in the last 120 days."}</Note>
      )}
      {data ? (
        <div className="mt-4">
          <p className="mb-2 text-xs text-[var(--muted)]">
            {data.file} · updated {data.modified.slice(0, 10)}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr>{data.headers.map((h) => <th key={h} className="pr-4 pb-1 font-medium">{h}</th>)}</tr>
              </thead>
              <tbody>
                {data.rows.map((r, i) => (
                  <tr key={i} className="border-t border-[var(--glass-border)]">
                    {r.map((c, j) => <td key={j} className="py-1 pr-4">{c}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-xs text-[var(--muted)]">
          LinkedIn only emails these numbers now and then. Post impressions and profile views come from a separate analytics export (CSV) saved in data/linkedin/. LinkedIn has no API for personal profiles.
        </p>
      )}
    </>
  );
}

const ADMISSIONS_LABEL: Record<AdmissionsStatus, { label: string; badge: string }> = {
  admitted: { label: "Admitted", badge: "badge-mint" },
  waitlisted: { label: "Waitlisted", badge: "badge-peach" },
  denied: { label: "Not admitted", badge: "badge-pink" },
  "action-needed": { label: "They need something", badge: "badge-peach" },
  interview: { label: "Interview", badge: "badge-lilac" },
  applied: { label: "Application received", badge: "badge-mint" },
  replied: { label: "They replied", badge: "badge-lilac" },
  waiting: { label: "Waiting on them", badge: "badge-neutral" },
  info: { label: "Info session", badge: "badge-neutral" },
  marketing: { label: "Mailing list", badge: "badge-neutral" },
};

function AdmissionsRow({ t }: { t: AdmissionsThread }) {
  const s = ADMISSIONS_LABEL[t.status];
  return (
    <li className="flex items-start justify-between gap-3 py-2.5">
      <span className="min-w-0">
        <a href={`https://mail.google.com/mail/u/0/#all/${t.id}`} target="_blank" rel="noreferrer" className="font-medium hover:underline">
          {t.school}: {t.subject}
        </a>
        <br />
        <span className="text-xs text-[var(--muted)]">
          {t.count} message{t.count === 1 ? "" : "s"}, {t.sentCount} from you · last {t.lastFrom === "me" ? "from you" : "from them"} {t.lastDate.slice(0, 10)} ({t.daysSince} days ago)
          {t.deadline ? ` · deadline in their email: ${t.deadline}` : ""}
          {t.quiet ? ` · quiet for ${ADMISSIONS_QUIET_DAYS}+ days` : t.nudge ? ` · ${ADMISSIONS_NUDGE_DAYS}+ days, time for a polite nudge` : ""}
        </span>
      </span>
      <span className={`badge ${s.badge} shrink-0`}>{s.label}</span>
    </li>
  );
}

function Admissions({ admissions }: { admissions: Loaded<AdmissionsThread[]> }) {
  if (admissions.error) return <Note>Gmail: {admissions.error}{admissions.reauth ? <Reconnect /> : null}</Note>;
  const all = admissions.data ?? [];
  if (!all.length) return <Note>No admissions emails found for UX or design programs in the last 18 months. Mail you send to an admissions office, or a school writes you, shows up here.</Note>;
  const people = all.filter((t) => t.status !== "marketing");
  const yours = people.filter((t) => t.yourMove);
  const nudges = people.filter((t) => t.nudge);
  const decided = people.filter((t) => ["admitted", "waitlisted", "denied"].includes(t.status));
  const rest = people.filter((t) => !t.yourMove && !t.nudge && !decided.includes(t));
  const marketing = all.filter((t) => t.status === "marketing");
  const list = (items: AdmissionsThread[]) => <ul className="divide-y divide-[var(--glass-border)]">{items.map((t) => <AdmissionsRow key={t.id} t={t} />)}</ul>;
  const schools = new Set(people.map((t) => t.school)).size;
  return (
    <>
      <p className="text-[var(--muted)]">
        {schools} school{schools === 1 ? "" : "s"} · {yours.length} need{yours.length === 1 ? "s" : ""} you · {nudges.length} due a nudge · {decided.length} decided
      </p>
      {yours.length ? <><h3 className="mt-5 font-medium">Your move</h3>{list(yours)}</> : null}
      {nudges.length ? <><h3 className="mt-5 font-medium">You wrote last, no answer yet</h3>{list(nudges)}</> : null}
      {rest.length ? <Fold label="Everything else" count={rest.length}>{list(rest)}</Fold> : null}
      {decided.length ? <Fold label="Decisions" count={decided.length}>{list(decided)}</Fold> : null}
      {marketing.length ? <Fold label="Mailing lists from schools" count={marketing.length}>{list(marketing)}</Fold> : null}
      <details className="mt-5 text-sm text-[var(--muted)]">
        <summary className="cursor-pointer">How these are sorted</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>A thread counts when the other side is a school, an admissions mailbox or a program provider, and the mail is about applying to a UX, HCI or design program.</li>
          <li>Your move: they asked for transcripts, recommendations or a fee, offered an interview, or admitted you.</li>
          <li>Nudge: you wrote last and {ADMISSIONS_NUDGE_DAYS} days passed. Quiet: {ADMISSIONS_QUIET_DAYS} days.</li>
          <li>Mailing lists: school mail with an unsubscribe link that you never replied to.</li>
          <li>Subject lines and a short preview are read. Nothing is sent or changed in Gmail.</li>
        </ul>
      </details>
    </>
  );
}

function Today({ items, state, checkedAt }: { items: ReturnType<typeof todayQueue>; state: TodayState; checkedAt: string }) {
  return (
    <Card title="Today" emoji="☀️" subtitle="Only what needs you now, most urgent first." stamp={[["Checked", checkedAt]]}>
      {state.note ? <div className="mb-3"><Incomplete note={state.note} /></div> : null}
      {items.length ? (
        <ul className="divide-y divide-[var(--glass-border)]">
          {items.map((i) => (
            <li key={i.text}>
              <a href={i.href} className="flex items-start gap-3 py-3 hover:underline">
                <span aria-hidden className="text-xl">{i.emoji}</span>
                <span className="min-w-0 flex-1">{i.text}</span>
                {i.urgent ? <span className="badge badge-pink shrink-0">Now</span> : null}
              </a>
            </li>
          ))}
        </ul>
      ) : state.status === "clear" ? (
        <p className="font-medium">🎉 Nothing needs you today.</p>
      ) : (
        <p className="text-[var(--muted)]">Nothing found in what could be checked.</p>
      )}
    </Card>
  );
}

/** Plot height in px. Bar heights are computed in px too: percentage heights inside an unsized flex column collapse to 0. */
const PACE_PLOT = 112;

function PaceChart({ weekly }: { weekly: Funnel["weekly"] }) {
  const s = paceSummary(weekly);
  const peak = Math.max(1, s.best);
  const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const last = weekly.length - 1;
  const bestIndex = s.best ? weekly.findIndex((w) => w.count === s.best) : -1;
  const n = (c: number) => `${c} application${c === 1 ? "" : "s"}`;
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-sm font-medium">Pace: applications sent per week</p>
        <p className="text-xs text-[var(--muted)]">
          Last 7 days <span className="font-semibold text-[var(--foreground)]">{s.thisWeek}</span> · 8-week average{" "}
          <span className="font-semibold text-[var(--foreground)]">{s.average}</span>/week · Best{" "}
          <span className="font-semibold text-[var(--foreground)]">{s.best}</span>
        </p>
      </div>
      <div role="img" aria-label={`Applications sent per week, last 8 weeks, oldest first: ${weekly.map((w) => `week of ${day(w.weekStart)} ${w.count}`).join(", ")}`} className="mt-4">
        <div className="flex items-end gap-[2px] border-b border-[var(--glass-border)]" style={{ height: PACE_PLOT }}>
          {weekly.map((w, i) => {
            const h = w.count ? Math.max(4, Math.round((w.count / peak) * (PACE_PLOT - 20))) : 0;
            const labelled = w.count > 0 && (i === last || i === bestIndex);
            return (
              <div key={w.weekStart} className="group relative flex h-full flex-1 flex-col items-center justify-end" tabIndex={0} aria-label={`Week of ${day(w.weekStart)}: ${n(w.count)}`}>
                {labelled ? <span className="mb-1 text-[0.7rem] font-semibold tabular-nums">{w.count}</span> : null}
                <div className="w-full max-w-10 rounded-t" style={{ height: h, background: "var(--accent)" }} />
                <span role="tooltip" className="pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-lg bg-[var(--foreground)] px-2 py-1 text-xs text-[var(--background)] shadow group-hover:block group-focus:block">
                  Week of {day(w.weekStart)}: {n(w.count)}
                </span>
              </div>
            );
          })}
        </div>
        <div className="mt-1.5 flex gap-[2px]" aria-hidden>
          {weekly.map((w, i) => (
            <span key={w.weekStart} className={`flex-1 truncate text-center text-[0.68rem] tabular-nums ${i === last ? "font-medium text-[var(--foreground)]" : "text-[var(--muted)]"}`}>
              {day(w.weekStart)}
            </span>
          ))}
        </div>
      </div>
    </>
  );
}

function Kpis({ f, headline, applicationsOnLinkedIn, failed, missingReply }: { f: Funnel; headline: string | null; applicationsOnLinkedIn: number | null; failed: boolean; missingReply: number }) {
  // An unread pipeline is not an empty one: show a dash and say why, never zeros.
  if (failed) {
    return (
      <div>
        <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
          <StatTile value="—" label="Applications sent" color="var(--sky)" emoji="🚀" />
          <StatTile value="—" label="Real replies" color="var(--mint)" emoji="💬" />
          <StatTile value="—" label="Waiting on an answer" color="var(--lilac)" emoji="⏳" />
          <StatTile value="—" label="Saved to review" color="var(--pink)" emoji="🔖" />
        </div>
        <div className="mt-4"><Incomplete note="Couldn't read your job list just now, so these counts are not shown." /></div>
      </div>
    );
  }
  return (
    <div>
      {headline ? <p className="mb-4 text-xl font-medium">{headline}</p> : null}
      <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
        <StatTile value={f.sent} label="Applications sent" note={`${f.sentLast30} in the last 30 days`} color="var(--sky)" emoji="🚀" />
        <StatTile value={f.replied} label="Real replies" note={replyTileNote(f, missingReply)} color="var(--mint)" emoji="💬" />
        <StatTile value={f.waiting} label="Waiting on an answer" note="applied, nothing back yet" color="var(--lilac)" emoji="⏳" />
        <StatTile value={f.saved} label="Saved to review" note="not applied to yet" color="var(--pink)" emoji="🔖" />
      </div>
      <div className="glass mt-4 rounded-3xl p-5 sm:mt-6">
        <PaceChart weekly={f.weekly} />
        <p className="mt-4 text-xs text-[var(--muted)]">
          Counted from your pipeline stages. A real reply is a person writing back (replied, interview or offer); rejections are not counted as replies, and the rate appears once 10 are sent.
          {applicationsOnLinkedIn ? ` Your ${applicationsOnLinkedIn} LinkedIn applications since 2017 have no outcome data, so they are not in the rate.` : ""}
        </p>
        <p className="mt-2 text-xs">
          <a className="underline" href="/dashboard/report" download>Download this week&rsquo;s report (Markdown)</a>
          <span className="text-[var(--muted)]"> Same counts as above, plus anything stale. Made by code from your pipeline; no notes, contacts or links.</span>
        </p>
      </div>
    </div>
  );
}

function KeyDates({ dates, programs, today }: { dates: KeyDate[]; programs: ProgramView[]; today: string }) {
  const upcoming = dates.filter((d) => d.daysLeft >= 0);
  const past = dates.filter((d) => d.daysLeft < 0);
  const tone = (d: KeyDate) => (d.daysLeft <= 7 ? "badge-pink" : d.daysLeft <= 30 ? "badge-peach" : "badge-neutral");
  const when = (n: number) => (n < 0 ? `${-n}d ago` : n === 0 ? "today" : `${n}d`);
  const month = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const months = [...new Set(upcoming.map((d) => d.date.slice(0, 7)))];
  const nextFor = (id: string) => upcoming.find((d) => d.programId === id);
  return (
    <>
      {upcoming.length ? (
        months.map((m) => (
          <div key={m} className="mt-4 first:mt-0">
            <h3 className="text-sm font-medium text-[var(--muted)]">{month(`${m}-01`)}</h3>
            <ul className="mt-1 divide-y divide-[var(--glass-border)]">
              {upcoming.filter((d) => d.date.startsWith(m)).map((d) => (
                <li key={`${d.programId}${d.date}${d.label}`} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <span className="font-medium">{d.school}</span>
                    <span className="text-[var(--muted)]"> · {d.label}</span>
                    <br />
                    <span className="text-xs text-[var(--muted)]">{new Date(`${d.date}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })}{d.kind === "nudge" ? " · from your last email" : ""}</span>
                  </span>
                  <span className={`badge ${tone(d)} shrink-0`}>{when(d.daysLeft)}</span>
                </li>
              ))}
            </ul>
          </div>
        ))
      ) : (
        <Note>No dates yet. Open a program above and add its deadline and other dates.</Note>
      )}
      {programs.length ? (
        <div className="mt-8 overflow-x-auto">
          <h3 className="font-medium">Per program</h3>
          <table className="mt-2 w-full min-w-[34rem] text-left text-sm">
            <thead>
              <tr className="text-[var(--muted)]">
                <th scope="col" className="pr-4 pb-2 font-normal">Program</th>
                <th scope="col" className="pr-4 pb-2 font-normal">Deadline</th>
                <th scope="col" className="pr-4 pb-2 font-normal">Next date</th>
                <th scope="col" className="pb-2 font-normal">Last email</th>
              </tr>
            </thead>
            <tbody>
              {programs.map((p) => {
                const n = nextFor(p.id);
                return (
                  <tr key={p.id} className="border-t border-[var(--glass-border)] align-top">
                    <td className="py-2 pr-4"><span className="font-medium">{p.school}</span><br /><span className="text-xs text-[var(--muted)]">{STAGE_LABEL[p.stage]}</span></td>
                    <td className="py-2 pr-4">{p.deadline ? <>{p.deadline}<br /><span className="text-xs text-[var(--muted)]">{p.daysLeft !== null && p.daysLeft >= 0 ? `${p.daysLeft} days left` : "passed"}</span></> : <span className="text-[var(--muted)]">Not set</span>}</td>
                    <td className="py-2 pr-4">{n ? <>{n.date}<br /><span className="text-xs text-[var(--muted)]">{n.label}</span></> : <span className="text-[var(--muted)]">None</span>}</td>
                    <td className="py-2">{p.mail ? <>{p.mail.lastDate.slice(0, 10)}<br /><span className="text-xs text-[var(--muted)]">{Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(p.mail.lastDate)) / 86_400_000)} days ago</span></> : <span className="text-[var(--muted)]">None found</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      {past.length ? <Fold label="Dates that passed" count={past.length}><ul className="divide-y divide-[var(--glass-border)]">{past.map((d) => <li key={`${d.programId}${d.date}${d.label}`} className="py-2 text-sm">{d.date} · {d.school} · {d.label}</li>)}</ul></Fold> : null}
    </>
  );
}

/** The hub's own scores for the posting a packet was written for, so both signals sit side by side. Null when that posting is not scored. */
export function hubRating(posting: string | null | undefined, ranked: { all: { url: string; score: number; fit: number }[] } | null): string | null {
  if (!posting || !ranked) return null;
  const clean = (u: string) => u.split(/[?#]/)[0].replace(/\/+$/, "").toLowerCase();
  const hit = ranked.all.find((r) => clean(r.url) === clean(posting));
  return hit ? `The hub rates this ${hit.score}/5 for a reply and ${hit.fit}/5 for fit.` : null;
}

export type DashboardProps = {
  mail: Loaded<MailItem[]>;
  /** Offer and interview emails still waiting on you, and the ones you answered or marked Done. */
  needs: NeedsAnswer;
  admissions: Loaded<AdmissionsThread[]>;
  programs: ProgramView[];
  /** Schools you have emailed that are not on your program list yet. */
  unlistedSchools: string[];
  keyDates: KeyDate[];
  liMail: Loaded<LinkedInMailStat[]>;
  /** Google Analytics report emails, newest first. */
  gaReports: Loaded<GaReport[]>;
  /** From LinkedIn's data export, if imported. */
  liApps: LinkedInApplication[] | null;
  alerts: Loaded<Discovery>;
  stats: Loaded<PortfolioStats> | null;
  linkedin: LinkedInExport | null;
  pipeline: Loaded<PipelineData>;
  ranked: (ReturnType<typeof rankListings> & { postingsRead?: number; unread?: { title: string; company: string; url: string }[] }) | null;
  /** Live sources this load could not read (failed or timed out). */
  failures: Source[];
  /** Cards showing their last good copy, each with its age and why. */
  staleNotes?: string[];
  firstName: string;
  /** Application packets ready to review. */
  packets: { slug: string; title: string; verdictLabel: string; verdictLine?: string; posting?: string | null }[];
  /** When this page loaded its live data (ISO). */
  checkedAt: string;
  /** When .data/linkedin-applications.json was last imported (ISO), if it exists. */
  liAppsAt: string | null;
  /** ISO date, passed in because this component renders after the page has opted into request time. */
  today: string;
  secretProblem?: string;
};

export function DashboardUI({ mail, needs, admissions, programs, unlistedSchools, keyDates, liMail, gaReports, liApps, alerts, stats, linkedin, pipeline, ranked, failures, staleNotes = [], firstName, packets, checkedAt, liAppsAt, today, secretProblem }: DashboardProps) {
  const { all = [], stale = [] } = pipeline.data ?? {};
  const tracked = new Set(all.map((j) => j.jobKey));
  const newest = (dates: (string | undefined)[]) => dates.filter((d): d is string => Boolean(d)).toSorted().at(-1);
  const lastChange = newest(all.map((j) => j.updatedAt));
  const newestMail = newest((mail.data ?? []).map((m) => m.date));
  const newestJobEmail = newest((alerts.data?.jobs ?? []).map((j) => j.emailDate));
  const newestVisit = stats?.data?.daily.at(-1)?.day;
  const newestAdmissions = newest((admissions.data ?? []).map((t) => t.lastDate));
  const newestLi = liMail.data?.[0]?.date;

  const f = funnel(all, today);
  const queue = todayQueue({
    answers: needs.open.length,
    programsWaitingOnYou: programs.filter((p) => p.mail?.yourMove).map((p) => p.school),
    keyDates,
    quiet: stale.length,
    followUps: followUpsDue(all, today),
    packetsReady: packetsNeedingYou(packets).length,
    today,
  });
  const todayStatus = todayState(queue, failures);
  const gmailNote = failures.includes("gmail") ? couldNotCheck(["gmail"]) : null;
  const admissionsNote = failures.includes("admissions") ? couldNotCheck(["admissions"]) : null;
  const soon = keyDates.filter((k) => k.daysLeft >= 0 && k.daysLeft <= 14).length;
  const menu: SideMenuItem[] = [
    { target: "overview", label: "Today", emoji: "☀️", count: queue.length },
    { target: "job-search", label: "Your job search", emoji: "📋" },
    { target: "matches", label: "Jobs for you", emoji: "🎯" },
    { target: "/check", label: "Check a job", emoji: "🔎" },
    { target: "programs", label: "Graduate programs", emoji: "🎓" },
    { target: "key-dates", label: "Key dates", emoji: "🗓️", count: soon },
    { target: "audience", label: "Who is finding you", emoji: "👀" },
    { target: "/chats", label: "Saved chats", emoji: "💬" },
    { target: "/profile", label: "Your profile", emoji: "🪪" },
    { target: "/admin", label: "Friends", emoji: "👥" },
  ];

  return (
    <WithSideMenu menu={<SideMenu title="Career hub" items={menu} />} wide="max-w-7xl">
      <StageNoticeProvider>
      {secretProblem ? (
        <p className="mb-8 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          {secretProblem} Replace it in .env.local with the output of{" "}
          <code>openssl rand -base64 32</code>, then restart the dev server.
        </p>
      ) : null}
      {staleNotes.length ? (
        <div role="note" className="mb-6 rounded-xl p-3 text-sm" style={{ background: "color-mix(in oklab, var(--butter) 40%, transparent)" }}>
          <p className="font-medium">
            {staleNotes.length} {staleNotes.length === 1 ? "card is" : "cards are"} showing an older copy because the source did not answer.{" "}
            <a href="/dashboard" className="underline">Reload</a>
          </p>
          <details className="mt-1">
            <summary className="cursor-pointer text-[var(--muted)]">What failed</summary>
            <ul className="mt-1 list-disc pl-5">{staleNotes.map((n) => <li key={n}>{n}</li>)}</ul>
          </details>
          {staleNeedsReconnect(staleNotes) ? <Reconnect /> : null}
        </div>
      ) : null}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <SectionHeading eyebrow="Private · refreshed on every load" title={firstName ? `Hey ${firstName}` : "Today"} as="h1" />
        <div className="flex items-center gap-4 text-sm">
          <a href="/profile" className="text-[var(--muted)] hover:underline">Profile</a>
          <form action="/api/auth/signout" method="post">
            <button className="text-[var(--muted)] hover:underline">Sign out</button>
          </form>
        </div>
      </div>
      <p className="mt-4 max-w-prose text-lg text-[var(--muted)]">
        {todayHeadline(queue.length, todayStatus)}
      </p>
      <Stamp items={[["Page refreshed", checkedAt]]} />
      {pipeline.error ? <p className="mt-2 text-sm text-[var(--muted)]">Pipeline: {pipeline.error}</p> : null}

      <div id="overview" className="mt-10 grid scroll-mt-28 gap-6">
        <Today items={queue} state={todayStatus} checkedAt={checkedAt} />
        <BestNext ranked={ranked} />
        <Kpis f={f} headline={repliesHeadline(all, today)} applicationsOnLinkedIn={liApps?.length ?? null} failed={Boolean(pipeline.error) || failures.includes("pipeline")} missingReply={closedMissingReply(all).length} />
      </div>

      {needs.open.length || needs.hidden.length ? (
        <Card id="needs-answer" title="Needs an answer" emoji="💌" subtitle="Emails that look like an interview request or an offer. Ones you replied to in Gmail, or marked Done, move to Hidden until they write again." stamp={[["Checked", checkedAt]]} className="mt-8">
          {gmailNote ? <div className="mb-3"><Incomplete note={gmailNote} /></div> : null}
          <NeedsAnswerList needs={needs} />
        </Card>
      ) : null}
      {stale.length ? (
        <Card title="Gone quiet" emoji="🌙" subtitle={`${stale.length} application${stale.length === 1 ? "" : "s"} with no change for 60 days or more. Use the stage menu to close the ones you have moved on from.`} className="mt-8">
          <Fold label="See the list" count={stale.length}>
            <ul className="divide-y divide-[var(--glass-border)]">
              {stale.map((j) => (
                <li key={j.id} className="flex items-start justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className="font-medium">{j.title}</span> · {j.company}
                    <span className="ml-2 text-xs text-[var(--muted)]">applied {j.appliedOn ?? "date unknown"}</span>
                  </span>
                  <StageControl id={j.id} stage={j.stage} title={j.title} />
                </li>
              ))}
            </ul>
          </Fold>
        </Card>
      ) : null}
      {mail.error ? (
        <Card title="Email" emoji="📭" className="mt-8">
          <Note>Email is not connected, so replies are not checked here.</Note>
          {mail.reauth ? <Reconnect /> : null}
        </Card>
      ) : null}

      <Section id="job-search" title="Your job search" subtitle="Every application you have tracked, and what your inbox says back.">
        <RepliesStrip mail={mail} checkedAt={checkedAt} newestMail={newestMail} />
        <Card title="Your jobs" emoji="📋" subtitle="Each job you saved or applied to, with its two scores and its stage." stamp={[["Checked", checkedAt], ["Last change", lastChange]]}>
          <Jobs all={all} scores={new Map((ranked?.all ?? []).map((s) => [s.url, s]))} scoringFailed={failures.includes("ranking")} pipelineFailed={Boolean(pipeline.error) || failures.includes("pipeline")} today={today} />
        </Card>
      </Section>

      <Section id="matches" title="Jobs for you" subtitle="Full-time roles pulled from your newsletters and job alerts. The top picks come first, and every job found is listed below them with the same two scores.">
        <Card title="Found a job somewhere else?" emoji="🔎" subtitle="Paste a link or the posting text and see if it is worth applying to.">
          <a href="/check" className="btn btn-primary">Check a job</a>
        </Card>
        {packets.length ? (
          <Card id="packets" title="Ready to review before you apply" emoji="📝" subtitle="A fit read, a cover letter, and a resume for each. Drafts only; nothing is sent.">
            <ul className="divide-y divide-[var(--glass-border)]">
              {packets.map((p) => (
                <li key={p.slug} className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <a href={`/packets#${p.slug}`} className="font-medium hover:underline">{p.title}</a>
                    <span className="badge badge-neutral">{p.verdictLabel} fit</span>
                  </div>
                  {p.verdictLine ? <p className="mt-1 text-sm text-[var(--muted)]">{p.verdictLine}</p> : null}
                  {hubRating(p.posting, ranked) ? <p className="mt-1 text-xs text-[var(--muted)]">{hubRating(p.posting, ranked)}</p> : null}
                </li>
              ))}
            </ul>
            <p className="mt-4"><a href="/packets" className="btn btn-primary">Open all packets</a></p>
          </Card>
        ) : null}
        <Card title="Top picks" emoji="🎯" subtitle="Two meters per job, 1 to 5 pips, more is better. Chance of a reply: how likely a cold application is to be answered. Fit: how well your background matches what the job asks for. Both are estimates." stamp={[["Checked", checkedAt], ["Newest listing email", newestJobEmail]]}><NewJobs jobs={alerts} ranked={ranked} tracked={tracked} failures={failures} /></Card>
      </Section>

      <Section id="programs" title="Graduate programs" subtitle="Your emails with admissions offices for UX, HCI and design programs: what you sent, what came back, and what needs you next.">
        <Card title="My programs" emoji="🗂️" subtitle="Each program you are considering, with your deadline, where you are, and your own notes. Stored only on this Mac." stamp={[["Newest edit", newest(programs.map((p) => p.updatedAt))]]}>
          {unlistedSchools.length ? <p className="mb-4 rounded-xl p-3 text-sm" style={{ background: "color-mix(in oklab, var(--butter) 40%, transparent)" }}>You have emailed {unlistedSchools.join(", ")}, which {unlistedSchools.length === 1 ? "is" : "are"} not on this list. Add {unlistedSchools.length === 1 ? "it" : "them"} to keep notes next to the emails.</p> : null}
          <ProgramList programs={programs} />
        </Card>
        <div id="key-dates" className="scroll-mt-28">
          <Card title="Key dates" emoji="🗓️" subtitle="Every date to act on across your programs, soonest first: deadlines, your own extra dates, and when to nudge an office that has not answered." stamp={[["Checked", checkedAt]]}>
            {admissionsNote ? <div className="mb-4"><Incomplete note={admissionsNote} /></div> : null}
            <KeyDates dates={keyDates} programs={programs} today={today} />
          </Card>
        </div>
        <Card title="Admissions emails" emoji="🎓" subtitle="Read from your inbox and sent mail. Nothing is sent from here." stamp={[["Checked", checkedAt], ["Newest email", newestAdmissions]]}><Admissions admissions={admissions} /></Card>
      </Section>

      <Section id="audience" title="Who is finding you" subtitle="How many people visit your portfolio and see your LinkedIn posts, and what that suggests.">
        <AudienceGlance stats={stats} gaDate={gaReports.data?.[0]?.date} liDate={newestLi} newestVisit={newestVisit} today={today} />
        <Card title="Portfolio performance" emoji="👀" subtitle="Visits to hillaryesposito.com over the last 30 days, from Vercel." stamp={[["Checked", checkedAt], ["Latest day of data", newestVisit]]}>
          <Portfolio stats={stats} today={today} appliedOn={all.flatMap((j) => (j.appliedOn ? [j.appliedOn] : []))} />
        </Card>
        <Card title="Google Analytics report" emoji="📊" subtitle="Figures from Google's own report emails, copied as written and kept on this Mac. Nothing here is calculated by the hub." stamp={[["Checked", checkedAt], ["Newest report email", gaReports.data?.[0]?.date]]}>
          <GaReports reports={gaReports} />
        </Card>
        <Card title="LinkedIn analytics" emoji="📈" subtitle="LinkedIn shares few numbers by email. A full export adds more." stamp={[["Checked", checkedAt], ["Newest analytics email", newestLi], ["Applications imported", liAppsAt]]}><LinkedIn data={linkedin} mail={liMail} apps={mergeApplied(liApps ?? [], all)} today={today} /></Card>
      </Section>

      <AskDock />
      </StageNoticeProvider>
    </WithSideMenu>
  );
}
