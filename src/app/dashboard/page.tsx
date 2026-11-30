import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { SectionHeading } from "@/components/section-heading";
import type { ProgramView } from "./programs-ui";
import { DashboardUI, type Loaded, type PipelineData } from "./dashboard-ui";
import { getAdmissions } from "@/lib/dashboard/admissions";
import { getNeedsAnswer, splitNeedsAnswer } from "@/lib/dashboard/answered";
import { getDiscoveredJobs, getJobMail, getLinkedInMailStats, googleConfigured, ReauthRequired } from "@/lib/dashboard/gmail";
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
import { openPipeline } from "@/lib/jobs/pipeline";
import { readProfile } from "@/lib/profile/store";
import { checkSessionSecret } from "@/lib/security/env-check";
import { getPortfolioStats, vercelConfigured } from "@/lib/dashboard/vercel";

export const metadata: Metadata = { title: "Dashboard", robots: { index: false, follow: false } };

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
  const [mail, admissions, liMail, liApps, alerts, stats, linkedin, pipeline] = await Promise.all([
    load(() => getJobMail()),
    load(() => getAdmissions(today)),
    load(() => getLinkedInMailStats()),
    loadApplications(),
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
  const all = pipeline.data?.all ?? [];
  const toRank = dedupeListings([...(alerts.data?.jobs ?? []), ...savedListings(all)]);
  const ranked = toRank.length ? await rankWithPostings(toRank, (postings) => buildContext(all, mail.data ?? [], postings)) : null;
  const jobMail = mail.data ?? [];
  // If Gmail threads can't be read (signed out, offline), every offer and interview stays visible.
  const needs = await getNeedsAnswer(jobMail).catch(() => splitNeedsAnswer(jobMail, new Map(), {}));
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
      liApps={liApps}
      alerts={alerts}
      stats={stats}
      linkedin={linkedin}
      pipeline={pipeline}
      ranked={ranked}
      firstName={firstName}
      packets={splitPackets(await listPackets(), all).review.map((p) => ({ slug: p.slug, title: p.title, verdictLabel: p.verdictLabel }))}
      today={today}
      checkedAt={new Date().toISOString()}
      liAppsAt={await applicationsImportedAt()}
      secretProblem={secret.ok ? undefined : secret.reason}
    />
  );
}
