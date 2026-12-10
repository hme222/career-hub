import Link from "next/link";
import { Badge, WORK_MODE_TONES } from "@/components/badge";
import { matchSummary } from "@/lib/hosted/rank";
import {
  EMPLOYMENT_TYPE_LABELS,
  WORK_MODE_LABELS,
  formatPostedDate,
  type Job,
} from "@/lib/jobs";

/**
 * One role on a list. Hierarchy, most to least prominent: title, company, the summary, then where, pay and
 * when. Colour is kept for work mode, because it changes the decision; the area is a quiet neutral chip, and
 * callers leave it out when the whole list is already one area (pass no `categoryName`).
 */
export type CardMatch = { score: number; matchedCount: number; totalCount: number; reasons: string[]; gaps: string[] };

export function JobCard({ job, categoryName, match }: { job: Job; categoryName?: string; match?: CardMatch }) {
  const chips = categoryName || job.workMode || job.employmentType;
  return (
    <article className="glass iri-ring group relative flex h-full flex-col rounded-3xl p-6 transition-transform duration-300 hover:-translate-y-1 motion-reduce:transition-none motion-reduce:hover:translate-y-0">
      <h3 className="font-display text-2xl font-medium leading-tight tracking-tight">
        {/* The link's ::after covers the whole card so the entire card is clickable. */}
        <Link
          href={`/jobs/${job.slug}`}
          className="after:absolute after:inset-0 after:rounded-3xl after:content-['']"
        >
          {job.title}
        </Link>
      </h3>

      <p className="mt-1 text-[0.95rem] font-medium text-foreground">{job.company}</p>

      {chips ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {job.workMode ? <Badge tone={WORK_MODE_TONES[job.workMode]}>{WORK_MODE_LABELS[job.workMode]}</Badge> : null}
          {job.employmentType ? <Badge>{EMPLOYMENT_TYPE_LABELS[job.employmentType]}</Badge> : null}
          {categoryName ? <Badge>{categoryName}</Badge> : null}
        </div>
      ) : null}

      {match ? (
        <div className="mt-3 text-sm">
          <p className="font-medium text-foreground">
            {match.totalCount ? `${match.score}% match` : "Match not scored"}
            <span className="font-normal text-muted">{` · ${matchSummary(match)}`}</span>
          </p>
          {(match.reasons[0] ?? match.gaps[0]) ? (
            <p className="mt-1 line-clamp-2 text-muted">{match.reasons[0] ?? match.gaps[0]}</p>
          ) : null}
        </div>
      ) : null}

      <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-muted">
        {job.summary ?? (job.postingRead ? "The posting has no role description to summarize." : "Posting text not available yet; open the posting for details.")}
      </p>

      <dl className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-5 text-sm text-muted">
        <div className="flex">
          <dt className="sr-only">Location</dt>
          <dd>{job.location ?? "Location not listed"}</dd>
        </div>
        {job.pay ? (
          <div className="flex items-center gap-2">
            <span aria-hidden>·</span>
            <dt className="sr-only">Compensation</dt>
            <dd className="font-medium text-foreground">{job.pay}</dd>
          </div>
        ) : null}
        <div className="flex items-center gap-2">
          <span aria-hidden>·</span>
          <dt className="sr-only">Added to the board</dt>
          <dd>Added {formatPostedDate(job.postedAt)}</dd>
        </div>
      </dl>
    </article>
  );
}
