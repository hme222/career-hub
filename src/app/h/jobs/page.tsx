import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { SectionHeading } from "@/components/section-heading";
import {
  filterJobs,
  jobFlags,
  parseFilters,
  parseSort,
  sortJobs,
  SOURCE_LABELS,
  SOURCES,
  STAGE_FILTER_LABELS,
  STAGE_FILTERS,
} from "@/lib/hosted/jobs-view";
import { emptyProfile } from "@/lib/hosted/profile";
import { hasRankableProfile, rankRoles, type RankedRole } from "@/lib/hosted/rank";
import { hostedContext, todayIso } from "../deps";
import { FlagBadges, formatDate, Loading, StageBadge } from "../ui";

/** The "Best fit" view: saved and fit-checked roles in rank order. Rule-based, from the saved roles and the profile only. */
function BestFit({ ranked, total, hasSkills }: { ranked: RankedRole[]; total: number; hasSkills: boolean }) {
  return (
    <>
      <div className="glass mt-8 flex flex-wrap items-center justify-between gap-4 rounded-3xl p-5">
        <p className="text-sm text-[var(--muted)]">
          Best fit is computed from your saved roles and your profile, not from outside sources. It only ranks roles you have saved or fit checked.
        </p>
        <Link href="/h/jobs" className="text-sm underline underline-offset-4">Back to active jobs</Link>
      </div>

      {hasSkills ? null : (
        <p className="mt-6 text-sm">
          Add skills to your profile to rank roles. <Link href="/h/profile" className="underline underline-offset-4">Open your profile</Link>
        </p>
      )}

      <p role="status" className="mt-6 text-sm text-[var(--muted)]">
        Showing {ranked.length} role{ranked.length === 1 ? "" : "s"} by best fit.
      </p>

      {ranked.length ? (
        <ol className="mt-3 space-y-3">
          {ranked.map(({ record: j, matchedCount, totalCount, reasons, gaps }, i) => (
            <li key={j.id} className="glass rounded-3xl p-5">
              <p className="font-medium">
                <span className="text-[var(--muted)]">{i + 1}. </span>
                <Link href={`/h/jobs/${j.id}`} className="underline-offset-4 hover:underline">{j.title}</Link>
                <span className="text-[var(--muted)]"> at {j.company}</span>
              </p>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-[var(--muted)]">
                <StageBadge stage={j.stage} />
                <span>{totalCount ? `Matches ${matchedCount} of ${totalCount} listed requirements` : "No listed requirements found"}</span>
              </p>
              <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <p className="font-medium">Why it fits</p>
                  {reasons.length ? (
                    <ul className="mt-1 list-disc pl-5">{reasons.map((r) => <li key={r}>{r}</li>)}</ul>
                  ) : (
                    <p className="mt-1 text-[var(--muted)]">No matches found yet.</p>
                  )}
                </div>
                <div>
                  <p className="font-medium">Gaps</p>
                  {gaps.length ? (
                    <ul className="mt-1 list-disc pl-5">{gaps.map((g) => <li key={g}>{g}</li>)}</ul>
                  ) : (
                    <p className="mt-1 text-[var(--muted)]">No gaps found.</p>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <div className="glass mt-3 rounded-3xl p-8 text-center">
          <p className="font-display text-xl font-medium">No roles to rank</p>
          <p className="mt-2 text-[var(--muted)]">
            {total === 0 ? "Add a job to start your list." : "Roles you have applied to or closed are not ranked."}
          </p>
          <Link href="/h/jobs" className="btn btn-ghost mt-5">Back to active jobs</Link>
        </div>
      )}
    </>
  );
}

/** The list reads its view from the address: /h/jobs?stage=closed&source=manual. A GET form writes it, so copying the address or pressing Back works. */
async function JobsView({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection(); // request-time page: the session decides what it shows
  const sp = await searchParams;
  const filters = parseFilters(sp);
  const sort = parseSort(sp);
  const { user, stores } = await hostedContext();
  const all = await stores.pipeline.list(user.id);
  if (sort === "best-fit") {
    const profile = { ...((await stores.profile.get(user.id)) ?? emptyProfile(user.email)), owner: {} };
    return <BestFit ranked={rankRoles(profile, all)} total={all.length} hasSkills={hasRankableProfile(profile)} />;
  }
  const today = todayIso();
  const shown = sortJobs(filterJobs(all, filters), today);
  const sourcesPresent = SOURCES.filter((s) => filters.source === s || all.some((j) => j.source === s));

  return (
    <>
      <form method="get" action="/h/jobs" autoComplete="off" aria-label="Filter your jobs" className="glass mt-8 flex flex-wrap items-end gap-4 rounded-3xl p-5">
        <div>
          <label htmlFor="f-stage" className="block text-sm font-medium">Show</label>
          <select id="f-stage" name="stage" defaultValue={filters.stage} className="field mt-1.5">
            {STAGE_FILTERS.map((s) => (
              <option key={s} value={s}>{STAGE_FILTER_LABELS[s]} jobs</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="f-source" className="block text-sm font-medium">Where it came from</label>
          <select id="f-source" name="source" defaultValue={filters.source} className="field mt-1.5">
            <option value="all">Any source</option>
            {sourcesPresent.map((s) => (
              <option key={s} value={s}>{SOURCE_LABELS[s]}</option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn btn-ghost">Apply filters</button>
        {filters.stage !== "active" || filters.source !== "all" ? (
          <Link href="/h/jobs" className="text-sm underline underline-offset-4">Back to active jobs</Link>
        ) : null}
      </form>

      <p className="mt-4 text-sm">
        <Link href="/h/jobs?sort=best-fit" className="underline underline-offset-4">See best fit for saved roles</Link>
        <span className="text-[var(--muted)]"> (a separate view; the filters above do not apply)</span>
      </p>

      <p role="status" className="mt-6 text-sm text-[var(--muted)]">
        Showing {shown.length} {STAGE_FILTER_LABELS[filters.stage].toLowerCase()} job{shown.length === 1 ? "" : "s"}
        {filters.source !== "all" ? `, ${SOURCE_LABELS[filters.source].toLowerCase()}` : ""}.
      </p>

      {shown.length ? (
        <div className="glass mt-3 overflow-x-auto rounded-3xl">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <caption className="sr-only">Your jobs</caption>
            <thead>
              <tr className="border-b border-[var(--glass-border)] text-[var(--muted)]">
                <th scope="col" className="px-5 py-3 font-medium">Role</th>
                <th scope="col" className="px-3 py-3 font-medium">Company</th>
                <th scope="col" className="px-3 py-3 font-medium">Stage</th>
                <th scope="col" className="px-5 py-3 font-medium">Follow-up due</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((j) => (
                <tr key={j.id} className="border-b border-[var(--glass-border)] last:border-0 align-top">
                  <th scope="row" className="px-5 py-4 font-medium">
                    <Link href={`/h/jobs/${j.id}`} className="underline-offset-4 hover:underline">{j.title}</Link>
                  </th>
                  <td className="px-3 py-4">{j.company}</td>
                  <td className="px-3 py-4"><StageBadge stage={j.stage} /></td>
                  <td className="px-5 py-4">
                    <span className="block">{formatDate(j.nextFollowUp)}</span>
                    <span className="mt-1.5 block"><FlagBadges flags={jobFlags(j, today)} /></span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="glass mt-3 rounded-3xl p-8 text-center">
          {all.length === 0 ? (
            <>
              <p className="font-display text-xl font-medium">No jobs yet</p>
              <p className="mt-2 text-[var(--muted)]">Paste a posting&apos;s title, company and text to start your list.</p>
              <Link href="/h/jobs/new" className="btn btn-primary mt-5">Add your first job</Link>
            </>
          ) : (
            <>
              <p className="font-display text-xl font-medium">No jobs match these filters</p>
              <p className="mt-2 text-[var(--muted)]">You have {all.length} job{all.length === 1 ? "" : "s"} in total.</p>
              <Link href="/h/jobs?stage=all" className="btn btn-ghost mt-5">Show all jobs</Link>
            </>
          )}
        </div>
      )}
    </>
  );
}

export default function JobsPage(props: PageProps<"/h/jobs">) {
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <SectionHeading eyebrow="Private to you" title="Your jobs" as="h1" />
        <Link href="/h/jobs/new" className="btn btn-primary">Add a job</Link>
      </div>
      <Suspense fallback={<Loading />}>
        <JobsView searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
