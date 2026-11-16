import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { SectionHeading } from "@/components/section-heading";
import {
  getDiscoveredJobs,
  getJobMail,
  googleConfigured,
  ReauthRequired,
  type Discovery,
  type MailItem,
  type MailStatus,
} from "@/lib/dashboard/gmail";
import { getLinkedInExport, type LinkedInExport } from "@/lib/dashboard/linkedin";
import { isOwnerSignedIn } from "@/lib/dashboard/session";
import { buildContext, loadWant } from "@/lib/discovery/context";
import { rankListings, type Scored } from "@/lib/discovery/score";
import { openPipeline } from "@/lib/jobs/pipeline";
import { PIPELINE_STAGES, type PipelineRecord } from "@/lib/jobs/types";
import { checkSessionSecret } from "@/lib/security/env-check";
import { getPortfolioStats, vercelConfigured, type PortfolioStats } from "@/lib/dashboard/vercel";

export const metadata: Metadata = { title: "Dashboard", robots: { index: false, follow: false } };

type Loaded<T> = { data?: T; error?: string; reauth?: boolean };

async function load<T>(fn: () => Promise<T>): Promise<Loaded<T>> {
  try {
    return { data: await fn() };
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Something went wrong",
      reauth: e instanceof ReauthRequired,
    };
  }
}

const ERRORS: Record<string, string> = {
  "google-not-configured": "Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env.local, then restart the dev server.",
  "bad-state": "Sign-in expired. Try again.",
  "not-owner": "That Google account is not the owner account.",
  "sign-in-failed": "Google sign-in failed. Try again.",
};

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-black/5 bg-white/70 p-6 shadow-sm backdrop-blur">
      <h2 className="font-display text-xl font-medium">{title}</h2>
      <div className="mt-4 text-sm">{children}</div>
    </section>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="text-black/60">{children}</p>;
}

function Reconnect() {
  return (
    <a href="/api/auth/google" className="mt-2 inline-block rounded-full bg-black px-4 py-1.5 text-xs text-white">
      Reconnect Google
    </a>
  );
}

const STAGE_LABEL: Record<PipelineRecord["stage"], string> = {
  saved: "Saved",
  "fit-checked": "Fit checked",
  applied: "Applied",
  replied: "Replied",
  interview: "Interview",
  offer: "Offer",
  closed: "Closed",
};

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
      <span className="ml-2 text-xs text-black/50">{m.date.slice(0, 10)}</span>
    </li>
  );
}

function Fold({ label, count, children }: { label: string; count: number; children: React.ReactNode }) {
  return (
    <details className="mt-3">
      <summary className="cursor-pointer text-black/70">
        {label} <span className="text-black/50">({count})</span>
      </summary>
      <div className="mt-1">{children}</div>
    </details>
  );
}

function DoNow({
  stale,
  needsYou,
  mail,
}: {
  stale: PipelineRecord[];
  needsYou: MailItem[];
  mail: Loaded<MailItem[]>;
}) {
  const empty = !stale.length && !needsYou.length;
  return (
    <>
      {empty && !mail.error ? <Note>Nothing needs you today.</Note> : null}
      {needsYou.length ? (
        <>
          <h3 className="font-medium">Reply or schedule</h3>
          <ul className="divide-y divide-black/5">{needsYou.map((m) => <MailRow key={m.id} m={m} />)}</ul>
        </>
      ) : null}
      {stale.length ? (
        <>
          <h3 className="mt-4 font-medium first:mt-0">Quiet for 60+ days</h3>
          <p className="text-black/70">{stale.map((j) => `${j.title} · ${j.company}`).join("; ")}. Close them if you have moved on.</p>
        </>
      ) : null}
      {mail.error ? (
        <div className="mt-4">
          <Note>Email is not connected, so replies are not checked here.</Note>
          {mail.reauth ? <Reconnect /> : null}
        </div>
      ) : null}
    </>
  );
}

function Jobs({ all }: { all: PipelineRecord[] }) {
  if (!all.length) return <Note>No jobs tracked yet. Ask the agent to add one, or add it through the career-hub tools.</Note>;
  const order = PIPELINE_STAGES as readonly string[];
  const open = all
    .filter((j) => j.stage !== "closed")
    .toSorted((a, b) => order.indexOf(b.stage) - order.indexOf(a.stage) || (b.appliedOn ?? "").localeCompare(a.appliedOn ?? ""));
  const closed = all.filter((j) => j.stage === "closed");
  return (
    <>
      {open.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="text-black/50">
                <th scope="col" className="pr-4 pb-1 font-normal">Job</th>
                <th scope="col" className="pr-4 pb-1 font-normal">Stage</th>
                <th scope="col" className="pb-1 font-normal">Applied</th>
              </tr>
            </thead>
            <tbody>
              {open.map((j) => (
                <tr key={j.id} className="border-t border-black/5 align-top">
                  <td className="py-2 pr-4">
                    <span className="font-medium">{j.title}</span>
                    <br />
                    <span className="text-black/60">{j.company}</span>
                  </td>
                  <td className="py-2 pr-4">{STAGE_LABEL[j.stage]}</td>
                  <td className="py-2 whitespace-nowrap">{j.appliedOn ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Note>No open jobs.</Note>
      )}
      {closed.length ? (
        <Fold label="Closed" count={closed.length}>
          <ul className="divide-y divide-black/5">
            {closed.map((j) => (
              <li key={j.id} className="py-2">
                <span className="font-medium">{j.title}</span> · {j.company}
              </li>
            ))}
          </ul>
        </Fold>
      ) : null}
    </>
  );
}

function Replies({ mail }: { mail: Loaded<MailItem[]> }) {
  if (mail.error) return <Note>Gmail: {mail.error}</Note>;
  const items = (mail.data ?? []).toSorted((a, b) => b.date.localeCompare(a.date));
  if (!items.length) return <Note>No job-related mail in the last 60 days.</Note>;
  const by = (...st: MailStatus[]) => items.filter((m) => st.includes(m.status));
  const waiting = by("applied");
  const rejected = by("rejected");
  const other = by("other");
  const hidden = by("noise").length;
  return (
    <>
      <p className="text-black/70">
        {waiting.length} waiting · {rejected.length} rejected
      </p>
      {waiting.length ? (
        <Fold label="Waiting on a reply" count={waiting.length}>
          <ul className="divide-y divide-black/5">{waiting.map((m) => <MailRow key={m.id} m={m} />)}</ul>
        </Fold>
      ) : null}
      {rejected.length ? (
        <Fold label="Rejections" count={rejected.length}>
          <ul className="divide-y divide-black/5">{rejected.map((m) => <MailRow key={m.id} m={m} />)}</ul>
        </Fold>
      ) : null}
      {other.length ? (
        <Fold label="Other mail" count={other.length}>
          <ul className="divide-y divide-black/5">{other.map((m) => <MailRow key={m.id} m={m} />)}</ul>
        </Fold>
      ) : null}
      {hidden ? <p className="mt-3 text-xs text-black/50">{hidden} newsletters and event emails hidden.</p> : null}
    </>
  );
}

const FAMILIES = ["UX Researcher", "UX Engineer", "Digital Product Designer"] as const;

function host(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function ScoredRow({ j }: { j: Scored }) {
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span>
          <a href={j.url} target="_blank" rel="noreferrer" className="font-medium hover:underline">
            {j.title}
          </a>
          <span className="text-black/70"> · {j.company || "Company not listed"}</span>
        </span>
        <span className="whitespace-nowrap font-medium">
          {j.score}/5 <span className="font-normal text-black/50">· you want it {j.want}/5</span>
        </span>
      </div>
      <p className="text-xs text-black/50">
        {j.family} · {j.source} · {j.emailDate.slice(0, 10)} · {host(j.url)}
        {j.pay ? ` · ${j.pay}` : ""}
      </p>
      <p className="mt-1">
        <span className="font-medium">{j.next}.</span> {j.meaning}
      </p>
      <details className="mt-1">
        <summary className="cursor-pointer text-xs text-black/60">Why this score</summary>
        <ul className="mt-1 list-disc pl-5 text-black/70">
          {j.reasons.map((r) => <li key={r}>{r}</li>)}
          {j.raise.map((r) => <li key={r}><span className="font-medium">To raise it:</span> {r}</li>)}
        </ul>
      </details>
    </li>
  );
}

function NewJobs({ jobs, ranked }: { jobs: Loaded<Discovery>; ranked: ReturnType<typeof rankListings> | null }) {
  if (jobs.error) return <><Note>Job emails: {jobs.error}</Note>{jobs.reauth ? <Reconnect /> : null}</>;
  const d = jobs.data;
  if (!d || !d.jobs.length || !ranked) return <Note>No matching jobs in your recent newsletters and alerts.</Note>;
  return (
    <>
      <p className="text-black/70">
        {d.jobs.length} jobs in New York or remote US from {d.issues} recent email{d.issues === 1 ? "" : "s"}.
        {ranked.skipped ? ` ${ranked.skipped} skipped because you already applied there.` : ""}
      </p>
      <h3 className="mt-4 font-medium">
        {ranked.best.length === 0
          ? "Nothing scores 3 or higher right now"
          : ranked.fallback
            ? "Nothing scores 4 or higher. Nearest matches:"
            : "Worth applying to now"}
      </h3>
      {ranked.best.length ? <ul className="divide-y divide-black/5">{ranked.best.map((j) => <ScoredRow key={j.url} j={j} />)}</ul> : null}
      <p className="mt-3 text-xs text-black/50">
        This is an estimate from the signals above, not a prediction. A cold application usually gets no human reply, so a 4 is rare and a 5 needs a referral.
        There is no outcome history yet, so the scores are not calibrated.
      </p>
      {FAMILIES.map((f) => {
        const rows = d.jobs.filter((j) => j.family === f);
        if (!rows.length) return null;
        return (
          <Fold key={f} label={`All ${f} listings`} count={rows.length}>
            <ul className="divide-y divide-black/5">
              {rows.slice(0, 25).map((j) => (
                <li key={j.url} className="py-2">
                  <a href={j.url} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                    {j.title}
                  </a>
                  <span className="text-black/70"> · {j.company || "Company not listed"}</span>
                  <br />
                  <span className="text-xs text-black/50">
                    {j.source} · {j.emailDate.slice(0, 10)} · {host(j.url)}
                  </span>
                </li>
              ))}
            </ul>
            {rows.length > 25 ? <p className="py-2 text-xs text-black/50">Showing the newest 25 of {rows.length}.</p> : null}
          </Fold>
        );
      })}
      {d.suspicious ? (
        <p className="mt-3 text-xs text-black/50">{d.suspicious} listing{d.suspicious === 1 ? "" : "s"} hidden because the text looked like instructions to an AI.</p>
      ) : null}
    </>
  );
}

function Portfolio({ stats }: { stats: Loaded<PortfolioStats> | null }) {
  if (!stats) return <Note>Not connected. Visits come from Vercel Web Analytics, so the portfolio has to be hosted on Vercel. Add VERCEL_TOKEN and VERCEL_PROJECT_ID to .env.local, then restart the dev server.</Note>;
  if (stats.error) return <Note>Vercel: {stats.error}</Note>;
  const s = stats.data!;
  const max = Math.max(1, ...s.daily.map((d) => d.pageviews));
  return (
    <>
      <p className="text-3xl font-medium">
        {s.visitors} <span className="text-sm text-black/60">visitors · {s.pageviews} page views, last 30 days</span>
      </p>
      <div className="mt-3 flex h-16 items-end gap-0.5" aria-hidden>
        {s.daily.map((d) => (
          <div key={d.day} className="flex-1 rounded-t bg-[var(--accent)]" style={{ height: `${(d.pageviews / max) * 100}%` }} title={`${d.day}: ${d.pageviews}`} />
        ))}
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {[["Top pages", s.topRoutes], ["Top referrers", s.topReferrers]].map(([label, rows]) => (
          <div key={label as string}>
            <h3 className="font-medium">{label as string}</h3>
            <ul>
              {(rows as PortfolioStats["topRoutes"]).map((r) => (
                <li key={r.label} className="flex justify-between">
                  <span>{r.label}</span>
                  <span className="text-black/50">{r.pageviews}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </>
  );
}

function LinkedIn({ data }: { data: LinkedInExport | null }) {
  if (!data) return <Note>No export yet. LinkedIn has no analytics API, so export your post or profile analytics as a CSV and save it in data/linkedin/. The newest file shows here on every load.</Note>;
  return (
    <>
      <p className="mb-2 text-xs text-black/50">
        {data.file} · updated {data.modified.slice(0, 10)}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead>
            <tr>{data.headers.map((h) => <th key={h} className="pr-4 pb-1 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {data.rows.map((r, i) => (
              <tr key={i} className="border-t border-black/5">
                {r.map((c, j) => <td key={j} className="py-1 pr-4">{c}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

type PipelineData = { all: PipelineRecord[]; stale: PipelineRecord[] };

export default function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-5xl px-6 py-16 text-sm text-black/60">Loading…</main>}>
      <DashboardView searchParams={searchParams} />
    </Suspense>
  );
}

async function DashboardView({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await connection();
  const { error } = await searchParams;
  const signedIn = await isOwnerSignedIn();

  if (!signedIn) {
    return (
      <main className="mx-auto max-w-xl px-6 py-24">
        <SectionHeading eyebrow="Private" title="Dashboard" as="h1" />
        {error ? <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{ERRORS[error] ?? "Sign-in problem."}</p> : null}
        <p className="mt-4 text-black/70">Owner only. Sign in with the Google account that owns this hub; the same sign-in connects Gmail (read-only).</p>
        <a href="/api/auth/google" className="mt-6 inline-block rounded-full bg-black px-5 py-2.5 text-sm text-white">
          {googleConfigured() ? "Sign in with Google" : "Set up Google sign-in"}
        </a>
      </main>
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  const [mail, alerts, stats, linkedin, pipeline] = await Promise.all([
    load(() => getJobMail()),
    load(() => getDiscoveredJobs()),
    vercelConfigured() ? load(() => getPortfolioStats()) : Promise.resolve(null),
    getLinkedInExport(),
    load(async (): Promise<PipelineData> => {
      const db = openPipeline();
      try {
        return { all: db.list(), stale: db.stale(today) };
      } finally {
        db.close();
      }
    }),
  ]);

  const secret = checkSessionSecret(process.env.SESSION_SECRET);

  const { all = [], stale = [] } = pipeline.data ?? {};
  const needsYou = (mail.data ?? []).filter((m) => m.status === "offer" || m.status === "interview");
  const ranked = alerts.data ? rankListings(alerts.data.jobs, buildContext(all, mail.data ?? [], await loadWant())) : null;
  const parts = [
    needsYou.length ? `${needsYou.length} email${needsYou.length === 1 ? "" : "s"} need${needsYou.length === 1 ? "s" : ""} you` : null,
  ].filter(Boolean);

  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      {secret.ok ? null : (
        <p className="mb-6 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          {secret.reason} Replace it in .env.local with the output of{" "}
          <code>openssl rand -base64 32</code>, then restart the dev server.
        </p>
      )}
      <div className="flex items-end justify-between gap-4">
        <SectionHeading eyebrow="Private · refreshed on every load" title="Today" as="h1" />
        <div className="flex items-center gap-4 text-sm">
          <a href="/profile" className="text-black/60 hover:underline">Profile</a>
          <form action="/api/auth/signout" method="post">
            <button className="text-black/60 hover:underline">Sign out</button>
          </form>
        </div>
      </div>
      <p className="mt-3 text-lg text-black/70">{parts.length ? parts.join(" · ") : "Nothing needs you today."}</p>
      {pipeline.error ? <p className="mt-2 text-sm text-black/60">Pipeline: {pipeline.error}</p> : null}
      <div className="mt-8 grid gap-6">
        <Card title="Do now"><DoNow stale={stale} needsYou={needsYou} mail={mail} /></Card>
        <Card title="Your jobs"><Jobs all={all} /></Card>
        <Card title="Replies from email"><Replies mail={mail} /></Card>
        <Card title="Best jobs for you right now"><NewJobs jobs={alerts} ranked={ranked} /></Card>
        <Card title="Portfolio visits"><Portfolio stats={stats} /></Card>
        <Card title="LinkedIn analytics"><LinkedIn data={linkedin} /></Card>
      </div>
    </main>
  );
}
