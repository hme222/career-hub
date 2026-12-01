import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Badge, WORK_MODE_TONES } from "@/components/badge";
import { JobCard } from "@/components/job-card";
import {
  EMPLOYMENT_TYPE_LABELS,
  WORK_MODE_LABELS,
  formatPostedDate,
  getCategories,
  getJobBySlug,
  getRelatedJobs,
} from "@/lib/jobs";

export async function generateMetadata({ params }: PageProps<"/jobs/[slug]">): Promise<Metadata> {
  await connection();
  const { slug } = await params;
  const job = await getJobBySlug(slug);
  if (!job) return { title: "Role not found" };
  return { title: job.title, description: `${job.company} · ${job.location ?? "Location not listed"}` };
}

async function JobDetail({ params }: { params: PageProps<"/jobs/[slug]">["params"] }) {
  await connection();
  const { slug } = await params;
  const job = await getJobBySlug(slug);
  if (!job) notFound();

  const [categories, related] = await Promise.all([getCategories(), getRelatedJobs(job, 2)]);
  const category = categories.find((c) => c.slug === job.categorySlug);

  // The side panel lists only what the posting states; everything it doesn't is named once, on one line.
  const facts: { label: string; value?: string }[] = [
    { label: "Location", value: job.location },
    { label: "Work mode", value: job.workMode ? WORK_MODE_LABELS[job.workMode] : undefined },
    { label: "Employment type", value: job.employmentType ? EMPLOYMENT_TYPE_LABELS[job.employmentType] : undefined },
    { label: "Experience", value: job.experience },
    { label: "Compensation", value: job.pay },
  ];
  const known = facts.filter((f) => f.value);
  const missing = facts.filter((f) => !f.value).map((f) => f.label.toLowerCase());

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="text-sm text-muted">
        <ol className="flex flex-wrap items-center gap-2">
          <li>
            <Link href="/jobs" className="hover:text-foreground">
              Open roles
            </Link>
          </li>
          {category ? (
            <>
              <li aria-hidden="true">/</li>
              <li>
                <Link href={`/jobs?category=${category.slug}`} className="hover:text-foreground">
                  {category.name}
                </Link>
              </li>
            </>
          ) : null}
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="text-foreground">
            {job.title}
          </li>
        </ol>
      </nav>

      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_340px]">
        {/* Main content */}
        <article>
          <header>
            <h1 className="font-display text-4xl font-medium leading-[1.05] tracking-tight sm:text-6xl">
              {job.title}
            </h1>
            <p className="mt-3 text-lg font-medium text-foreground">{job.company}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {job.workMode ? <Badge tone={WORK_MODE_TONES[job.workMode]}>{WORK_MODE_LABELS[job.workMode]}</Badge> : null}
              {job.employmentType ? <Badge>{EMPLOYMENT_TYPE_LABELS[job.employmentType]}</Badge> : null}
              {category ? <Badge>{category.name}</Badge> : null}
            </div>
            <p className="mt-3 text-sm text-muted">
              {job.location ?? "Location not listed"} · Added {formatPostedDate(job.postedAt)}
            </p>
          </header>

          <section className="mt-12">
            <h2 className="font-display text-3xl font-medium tracking-tight">About the role</h2>
            <p className="mt-4 max-w-prose text-lg leading-relaxed text-foreground/85">
              {job.summary ?? (job.postingRead ? "The posting has no role description to summarize." : "Posting text not available yet.")}
            </p>
            {job.summary ? <p className="mt-2 text-sm text-muted">Quoted from the posting.{job.applyUrl ? " Open it for the full description." : ""}</p> : null}
            <p className="mt-6 max-w-prose text-sm text-muted">
              {job.applyUrl
                ? `Applications are handled by ${job.company}, on the original posting.`
                : "The original posting link for this role could not be found, so there is no link to show."}{" "}
              Sourced by {job.source}.
            </p>
          </section>
        </article>

        {/* Sidebar summary */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="glass rounded-3xl p-6">
            <h2 className="eyebrow">Role summary</h2>
            {known.length ? (
              <dl className="mt-5 space-y-4 text-sm">
                {known.map((f) => (
                  <div key={f.label}>
                    <dt className="text-muted">{f.label}</dt>
                    <dd className="font-medium">{f.value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            {missing.length ? (
              <p className="mt-5 text-xs text-muted">
                {job.postingRead ? "Not stated in the posting" : "Not listed"}: {missing.join(", ")}.
              </p>
            ) : null}
            {job.applyUrl ? (
              <a href={job.applyUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary mt-6 w-full">
                Open the original posting ↗
              </a>
            ) : null}
          </div>
        </aside>
      </div>

      {/* Related roles */}
      {related.length > 0 ? (
        <section className="mt-20">
          <h2 className="font-display text-3xl font-medium tracking-tight">
            More in {category?.name ?? "this area"}
          </h2>
          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            {related.map((r) => (
              <JobCard key={r.id} job={r} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

export default function JobPage({ params }: PageProps<"/jobs/[slug]">) {
  // The role is looked up at request time (roles come from the cached UX Jobs board), so it streams in behind Suspense.
  return (
    <Suspense fallback={null}>
      <JobDetail params={params} />
    </Suspense>
  );
}
