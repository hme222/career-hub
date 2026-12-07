import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { SectionHeading } from "@/components/section-heading";
import type { ProgramView } from "./programs-ui";
import { DashboardUI, staleNotesFor, type Loaded, type PipelineData } from "./dashboard-ui";
import { getAdmissions } from "@/lib/dashboard/admissions";
import { getNeedsAnswer, splitNeedsAnswer } from "@/lib/dashboard/answered";
import { getDiscoveredJobs, getGaReports, getJobMail, getLinkedInMailStats, getNeedsMail, googleConfigured, mergeMail, ReauthRequired, type MailItem } from "@/lib/dashboard/gmail";
import { getLinkedInExport } from "@/lib/dashboard/linkedin";
import { applicationsImportedAt, loadApplications } from "@/lib/dashboard/linkedin-applications";
import { isOwnerSignedIn } from "@/lib/dashboard/session";
import { buildContext } from "@/lib/discovery/context";
import { savedListings } from "@/lib/discovery/saved";
import { dedupeListings } from "@/lib/discovery/parse";
import { rankWithPostings } from "@/lib/discovery/rank";
import { listPackets } from "@/lib/packets/packets";
import { splitPackets } from "@/lib/packets/status";
import { keyDates } from "@/lib/dashboard/overview";
import { loadPrograms, matchesSchool } from "@/lib/programs/store";
import { expiredSaved } from "@/lib/jobs/constants";
import { openPipeline } from "@/lib/jobs/pipeline";
import { stageChange } from "@/lib/jobs/stage-change";
import { readProfile } from "@/lib/profile/store";
import { checkSessionSecret } from "@/lib/security/env-check";
import { getPortfolioStats, vercelConfigured } from "@/lib/dashboard/vercel";
import { withDeadline } from "@/lib/dashboard/deadline";
import { loadWithFallback } from "@/lib/dashboard/last-good";
import type { Source } from "@/lib/dashboard/sources";

export const metadata: Metadata = { title: "Dashboard", robots: { index: false, follow: false } };

/**
 * Data for one card, or an error note. Never waits past the loader deadline.
 * With a key, a failed Gmail read falls back to the last good copy, marked stale.
 */
async function load<T>(fn: () => Promise<T>, key?: string): Promise<Loaded<T>> {
  if (key) return loadWithFallback(key, fn, { isReauth: (e) => e instanceof ReauthRequired });
  try {
    return { data: await withDeadline(fn()) };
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

export default function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <Suspense fallback={<div className="mx-auto max-w-5xl px-6 py-16 text-sm text-[var(--muted)]">Loading…</div>}>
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
      <div className="mx-auto max-w-xl px-6 py-24">
        <SectionHeading eyebrow="Private" title="Dashboard" as="h1" />
        {error ? <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{ERRORS[error] ?? "Sign-in problem."}</p> : null}
        <p className="mt-4 text-[var(--muted)]">Owner only. Sign in with the Google account that owns this hub; the same sign-in connects Gmail (read-only).</p>
        <a href="/api/auth/google" className="btn btn-primary mt-6">
          {googleConfigured() ? "Sign in with Google" : "Set up Google sign-in"}
        </a>
      </div>
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  const mailP = load(() => getJobMail(), "job-mail");
  const alertsP = load(() => getDiscoveredJobs(), "job-alerts");
  const pipelineP = load(async (): Promise<PipelineData> => {
    const db = openPipeline();
    try {
      // A saved job whose stored posting date is more than 30 days old is closed as "Posting expired". Jobs with no posting date are left alone.
      for (const job of expiredSaved(db.list(), today)) db.update(job.id, stageChange(job, "closed", "expired"));
      return { all: db.list(), stale: db.stale(today) };
    } finally {
      db.close();
    }
  });
  // Each follow-up step starts as soon as its own inputs arrive, and has its own deadline.
  // If Gmail threads can't be read (signed out, offline, slow), every offer and interview stays visible.
  // Interview and offer emails have their own search, so newer job mail can't push one past the 30 above.
  // If that search fails, Needs an answer still works from the 30 newest.
  // A failed read is remembered, so the page never turns it into "nothing needs you".
  // A saved copy of the interview and offer search is safe to fall back on: it can only over-report, never hide one.
  const needsMailP = loadWithFallback("needs-mail", getNeedsMail, { isReauth: (e) => e instanceof ReauthRequired }).then((l) => ({
    items: l.data ?? ([] as MailItem[]),
    failed: Boolean(l.error) || Boolean(l.staleAt),
    staleAt: l.staleAt,
    staleReason: l.staleReason,
  }));
  const needsP = Promise.all([mailP, needsMailP]).then(async ([m, extra]) => {
    const jobMail = mergeMail(m.data ?? [], extra.items);
    // If the thread reads fail, every offer and interview stays open: that over-reports, never under-reports.
    const needs = await withDeadline(getNeedsAnswer(jobMail)).catch(() => splitNeedsAnswer(jobMail, new Map(), {}));
    return { needs, failed: extra.failed, staleAt: extra.staleAt, staleReason: extra.staleReason };
  });
  const rankedP = Promise.all([mailP, alertsP, pipelineP]).then(async ([m, a, p]) => {
    const all = p.data?.all ?? [];
    const toRank = dedupeListings([...(a.data?.jobs ?? []), ...savedListings(all)]);
    if (!toRank.length) return { ranked: null, failed: false };
    // Unranked beats a stuck page: the Jobs for you card still lists the jobs, without scores.
    return withDeadline(rankWithPostings(toRank, (postings) => buildContext(all, m.data ?? [], postings))).then(
      (ranked) => ({ ranked, failed: false }),
      () => ({ ranked: null, failed: true }),
    );
  });
  const [mail, admissions, liMail, gaReports, liApps, alerts, stats, linkedin, pipeline, needsResult, rankedResult] = await Promise.all([
    mailP,
    load(() => getAdmissions(today), "admissions"),
    load(() => getLinkedInMailStats(), "linkedin-mail"),
    load(() => getGaReports(), "ga-reports"),
    loadApplications(),
    alertsP,
    vercelConfigured() ? load(() => getPortfolioStats()) : Promise.resolve(null),
    getLinkedInExport(),
    pipelineP,
    needsP,
    rankedP,
  ]);

  const { needs } = needsResult;
  const { ranked } = rankedResult;
  const failures: Source[] = [
    ...(mail.error || mail.staleAt || alerts.staleAt || needsResult.failed ? (["gmail"] as const) : []),
    ...(admissions.error || admissions.staleAt ? (["admissions"] as const) : []),
    ...(pipeline.error ? (["pipeline"] as const) : []),
    ...(rankedResult.failed ? (["ranking"] as const) : []),
  ];
  const staleNotes = staleNotesFor([
    ["Job emails", mail],
    ["Interview and offer emails", { staleAt: needsResult.staleAt, staleReason: needsResult.staleReason }],
    ["Job alerts", alerts],
    ["Admissions emails", admissions],
    ["LinkedIn emails", liMail],
    ["Google Analytics emails", gaReports],
  ]);
  const secret = checkSessionSecret(process.env.SESSION_SECRET);
  const all = pipeline.data?.all ?? [];
  const programList = await loadPrograms();
  const threads = (admissions.data ?? []).filter((t) => t.status !== "marketing");
  const programs: ProgramView[] = programList
    .map((p) => {
      const mine = threads.filter((t) => matchesSchool(p, t.school));
      const newest = mine.toSorted((a, b) => b.lastDate.localeCompare(a.lastDate))[0];
      return {
        ...p,
        mail: newest ? { count: mine.reduce((n, t) => n + t.count, 0), lastDate: newest.lastDate, status: newest.status, yourMove: mine.some((t) => t.yourMove), nudge: mine.some((t) => t.nudge) } : null,
        daysLeft: p.deadline ? Math.round((Date.parse(`${p.deadline}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000) : null,
      };
    })
    .toSorted((a, b) => (a.deadline || "9999").localeCompare(b.deadline || "9999") || a.school.localeCompare(b.school));
  const keyDateList = keyDates(programList, (p) => threads.filter((t) => matchesSchool(p, t.school)), today);
  const unlistedSchools = [...new Set(threads.filter((t) => !programList.some((p) => matchesSchool(p, t.school))).map((t) => t.school))];
  const firstName = await readProfile().then((p) => p.identity.firstName).catch(() => "");

  return (
    <DashboardUI
      mail={mail}
      needs={needs}
      admissions={admissions}
      programs={programs}
      unlistedSchools={unlistedSchools}
      keyDates={keyDateList}
      liMail={liMail}
      gaReports={gaReports}
      liApps={liApps}
      alerts={alerts}
      stats={stats}
      linkedin={linkedin}
      pipeline={pipeline}
      ranked={ranked}
      failures={failures}
      staleNotes={staleNotes}
      firstName={firstName}
      packets={splitPackets(await listPackets(), all).review.map((p) => ({ slug: p.slug, title: p.title, verdictLabel: p.verdictLabel, verdictLine: p.verdictLine, posting: p.posting }))}
      today={today}
      checkedAt={new Date().toISOString()}
      liAppsAt={await applicationsImportedAt()}
      secretProblem={secret.ok ? undefined : secret.reason}
    />
  );
}
