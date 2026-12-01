import Link from "next/link";
import { Badge, WORK_MODE_TONES } from "@/components/badge";
import {
  EMPLOYMENT_TYPE_LABELS,
  WORK_MODE_LABELS,
  formatPostedDate,
  type Job,
} from "@/lib/jobs";

export function JobCard({ job, categoryName }: { job: Job; categoryName?: string }) {
  return (
    <article className="glass iri-ring group relative h-full rounded-3xl p-6 transition-transform duration-300 hover:-translate-y-1 motion-reduce:transition-none motion-reduce:hover:translate-y-0">
      <div className="flex flex-wrap items-center gap-2">
        {categoryName ? <Badge tone="pink">{categoryName}</Badge> : null}
        {job.workMode ? <Badge tone={WORK_MODE_TONES[job.workMode]}>{WORK_MODE_LABELS[job.workMode]}</Badge> : null}
        {job.employmentType ? <Badge>{EMPLOYMENT_TYPE_LABELS[job.employmentType]}</Badge> : null}
      </div>

      <h3 className="font-display mt-4 text-2xl font-medium leading-tight tracking-tight">
        {/* The link's ::after covers the whole card so the entire card is clickable. */}
        <Link
          href={`/jobs/${job.slug}`}
          className="after:absolute after:inset-0 after:rounded-3xl after:content-['']"
        >
          {job.title}
        </Link>
      </h3>

      <p className="eyebrow mt-2 !tracking-[0.12em]">{job.company}</p>

      <p className="mt-3 text-sm leading-relaxed text-muted">
        {job.summary ?? (job.postingRead ? "The posting has no role description to summarize." : "Posting text not available yet; open the posting for details.")}
      </p>

      <dl className="mt-5 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
        <div className="flex gap-1">
          <dt className="sr-only">Location</dt>
          <dd>{job.location ?? "Location not listed"}</dd>
        </div>
        {job.pay ? (
          <div className="flex gap-1">
            <dt className="sr-only">Compensation</dt>
            <dd>{job.pay}</dd>
          </div>
        ) : null}
        <div className="flex gap-1">
          <dt className="sr-only">Added to the board</dt>
          <dd>Added {formatPostedDate(job.postedAt)}</dd>
        </div>
      </dl>
    </article>
  );
}
