import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { fitCheck } from "@/lib/fit/check";
import { listingCheck } from "@/lib/fit/listing";
import { closedReasonOf, CLOSED_REASONS, jobFlags } from "@/lib/hosted/jobs-view";
import { emptyProfile } from "@/lib/hosted/profile";
import { guardPostingText } from "@/lib/security/posting-guard";
import { hostedContext, todayIso } from "../../deps";
import { FitPanel } from "../../fit-panel";
import { FlagBadges, formatDate, Loading, StageBadge } from "../../ui";

/** One job, found by id among the signed-in user's own rows. An id that is not theirs is simply not found, and goes back to the list. */
async function JobView({ params }: { params: Promise<{ id: string }> }) {
  await connection(); // request-time page: the session decides what it shows
  const { id: rawId } = await params;
  const { user, stores } = await hostedContext();
  const job = /^\d{1,15}$/.test(rawId) ? await stores.pipeline.get(user.id, Number(rawId)) : undefined;
  if (!job) redirect("/h/jobs");

  const profile = { ...((await stores.profile.get(user.id)) ?? emptyProfile(user.email)), owner: {} };
  const today = todayIso();
  const description = job.description ?? "";
  const fit = fitCheck({ title: job.title, company: job.company, description }, profile);
  const listing = listingCheck({ description, createdAt: job.createdAt, today });
  const guard = guardPostingText(description);
  const reason = closedReasonOf(job.notes);

  return (
    <>
      <p className="text-sm"><Link href="/h/jobs" className="underline underline-offset-4">All jobs</Link></p>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-medium tracking-tight sm:text-4xl">{job.title}</h1>
          <p className="mt-1 text-lg text-[var(--muted)]">{job.company}</p>
        </div>
        <Link href={`/h/jobs/${job.id}/edit`} className="btn btn-primary">Edit</Link>
      </div>

      <section aria-labelledby="record-h" className="glass mt-8 rounded-3xl p-6 sm:p-8">
        <h2 id="record-h" className="font-display text-2xl font-medium">The record</h2>
        <dl className="mt-4 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
          <div><dt className="text-[var(--muted)]">Stage</dt><dd className="mt-1"><StageBadge stage={job.stage} /></dd></div>
          <div>
            <dt className="text-[var(--muted)]">Follow-up due</dt>
            <dd className="mt-1">
              {formatDate(job.nextFollowUp)}
              <span className="mt-1.5 block"><FlagBadges flags={jobFlags(job, today)} /></span>
            </dd>
          </div>
          <div><dt className="text-[var(--muted)]">Applied on</dt><dd className="mt-1">{formatDate(job.appliedOn)}</dd></div>
          <div><dt className="text-[var(--muted)]">Source</dt><dd className="mt-1">{job.source === "manual" ? "Pasted by you" : job.source}</dd></div>
          <div><dt className="text-[var(--muted)]">Added</dt><dd className="mt-1">{formatDate(job.createdAt)}</dd></div>
          <div><dt className="text-[var(--muted)]">Last changed</dt><dd className="mt-1">{formatDate(job.updatedAt)}</dd></div>
          {job.stage === "closed" ? (
            <div><dt className="text-[var(--muted)]">Why it closed</dt><dd className="mt-1">{reason ? CLOSED_REASONS[reason] : "Not recorded"}</dd></div>
          ) : null}
        </dl>
      </section>

      <section aria-labelledby="posting-h" className="glass mt-6 rounded-3xl p-6 sm:p-8">
        <h2 id="posting-h" className="font-display text-2xl font-medium">Posting text</h2>
        {guard.flagged ? (
          <div role="note" className="mt-3 rounded-xl p-3 text-sm" style={{ background: "color-mix(in oklab, var(--butter) 40%, transparent)" }}>
            <p className="font-medium">This text has wording aimed at an AI, not a reader. It is shown here and never followed.</p>
            <ul className="mt-1 list-disc pl-5">{guard.findings.slice(0, 5).map((f, i) => <li key={i}>{f.kind}: {f.excerpt}</li>)}</ul>
          </div>
        ) : null}
        {description ? <p className="mt-4 max-w-prose whitespace-pre-wrap text-sm leading-relaxed">{description}</p> : <p className="mt-3 text-[var(--muted)]">No posting text saved. Edit the job to paste it.</p>}
      </section>

      <section aria-labelledby="fit-h" className="glass mt-6 rounded-3xl p-6 sm:p-8">
        <h2 id="fit-h" className="font-display text-2xl font-medium">Fit check</h2>
        <p className="mb-4 mt-1 text-sm text-[var(--muted)]">Compared with the skills and job titles in your profile.</p>
        <FitPanel fit={fit} listing={listing} />
      </section>

      <section aria-labelledby="notes-h" className="glass mt-6 rounded-3xl p-6 sm:p-8">
        <h2 id="notes-h" className="font-display text-2xl font-medium">Notes</h2>
        <p className="mt-2 text-sm text-[var(--muted)]">Coming soon: notes for this job will live here.</p>
      </section>

      <section aria-labelledby="drafts-h" className="glass mt-6 rounded-3xl p-6 sm:p-8">
        <h2 id="drafts-h" className="font-display text-2xl font-medium">Follow-up drafts</h2>
        <p className="mt-2 text-sm text-[var(--muted)]">Coming soon: drafts of follow-up messages for this job will live here. You will always send them yourself.</p>
      </section>
    </>
  );
}

export default function JobPage(props: PageProps<"/h/jobs/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <JobView params={props.params} />
    </Suspense>
  );
}
