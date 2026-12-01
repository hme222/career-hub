import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { JobFilterBar } from "@/components/job-filters";
import { JobCard } from "@/components/job-card";
import { SectionHeading } from "@/components/section-heading";
import { SparkleField } from "@/components/sparkle";
import { getAlertJobs, type AlertJob } from "@/lib/dashboard/gmail";
import { isOwnerSignedIn } from "@/lib/dashboard/session";
import {
  EMPLOYMENT_TYPE_LABELS,
  WORK_MODE_LABELS,
  getCategories,
  getJobs,
  type EmploymentType,
  type JobFilters,
  type WorkMode,
} from "@/lib/jobs";

export const metadata: Metadata = {
  title: "Open roles",
  description: "Browse all open roles and filter by area, type, and work mode.",
};

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  const v = Array.isArray(value) ? value[0] : value;
  return v && v.trim() !== "" ? v : undefined;
}

function parseFilters(params: SearchParams, validCategories: string[]): JobFilters {
  const category = first(params.category);
  const type = first(params.type);
  const mode = first(params.mode);

  return {
    q: first(params.q),
    category: category && validCategories.includes(category) ? category : undefined,
    type: type && type in EMPLOYMENT_TYPE_LABELS ? (type as EmploymentType) : undefined,
    mode: mode && mode in WORK_MODE_LABELS ? (mode as WorkMode) : undefined,
  };
}

/**
 * Owner-only: roles found in the owner's job-alert emails. Renders nothing
 * (and never touches Gmail) unless the owner is signed in, so the public
 * board is unchanged.
 */
async function AlertJobsSection({ q }: { q?: string }) {
  if (!(await isOwnerSignedIn())) return null;
  let jobs: AlertJob[];
  try {
    jobs = await getAlertJobs(20);
  } catch {
    return null;
  }
  const needle = q?.toLowerCase();
  if (needle) jobs = jobs.filter((j) => j.title.toLowerCase().includes(needle));
  if (jobs.length === 0) return null;

  return (
    <section className="glass mt-8 rounded-3xl p-6" aria-labelledby="alert-jobs-heading">
      <p className="eyebrow">Only visible to you</p>
      <h2 id="alert-jobs-heading" className="font-display mt-1 text-2xl font-medium">
        From your alert emails
      </h2>
      <ul className="mt-4 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
        {jobs.map((job) => (
          <li key={job.url} className="flex items-baseline justify-between gap-3">
            <a href={job.url} target="_blank" rel="noreferrer" className="font-medium hover:underline">
              {job.title}
            </a>
            <span className="shrink-0 text-xs text-muted">
              {job.source} · {job.emailDate.slice(5, 10)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Filters live in the URL, so reading them is runtime data. Everything that
 * depends on searchParams lives in this component, which streams in behind a
 * <Suspense> boundary while the page header is prerendered.
 */
async function JobsBrowser({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection();
  const categories = await getCategories();
  const filters = parseFilters(await searchParams, categories.map((c) => c.slug));
  const [jobs, everyJob] = await Promise.all([getJobs(filters), getJobs()]);
  // Only offer filters the board's roles actually state; it does not list employment type for any role.
  const types = [...new Set(everyJob.flatMap((j) => (j.employmentType ? [j.employmentType] : [])))];
  const modes = [...new Set(everyJob.flatMap((j) => (j.workMode ? [j.workMode] : [])))];
  const categoryNames = Object.fromEntries(categories.map((c) => [c.slug, c.name]));

  return (
    <>
      <div className="mt-8">
        <JobFilterBar categories={categories} values={filters} types={types} modes={modes} />
      </div>

      <Suspense fallback={null}>
        <AlertJobsSection q={filters.q} />
      </Suspense>

      <p className="eyebrow mt-8" aria-live="polite">
        {jobs.length} {jobs.length === 1 ? "role" : "roles"} found
      </p>

      {jobs.length > 0 ? (
        <ul className="mt-4 grid gap-4 lg:grid-cols-2">
          {jobs.map((job) => (
            <li key={job.id}>
              <JobCard job={job} categoryName={filters.category ? undefined : categoryNames[job.categorySlug]} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="glass relative mt-4 overflow-hidden rounded-3xl p-10 text-center">
          <SparkleField />
          <h2 className="font-display text-2xl font-medium">No roles match those filters</h2>
          <p className="mt-2 text-sm text-muted">
            Try removing a filter or searching for something broader.
          </p>
        </div>
      )}
    </>
  );
}

function JobsBrowserSkeleton() {
  return (
    <div className="mt-8 animate-pulse space-y-4 motion-reduce:animate-none" aria-hidden="true">
      <div className="h-16 rounded-[2rem] bg-foreground/10" />
      <div className="grid gap-4 lg:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-48 rounded-3xl bg-foreground/10" />
        ))}
      </div>
    </div>
  );
}

export default function JobsPage({ searchParams }: PageProps<"/jobs">) {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
      <header>
        <SectionHeading as="h1" eyebrow="UX · product design · UX research" title="Open roles" />
        <p className="mt-3 max-w-xl text-muted">
          Find the role that fits. Filter by area, employment type, or work mode.
        </p>
      </header>

      <Suspense fallback={<JobsBrowserSkeleton />}>
        <JobsBrowser searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
