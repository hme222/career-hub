import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, WORK_MODE_TONES } from "@/components/badge";
import { JobCard } from "@/components/job-card";
import { Sparkle } from "@/components/sparkle";
import {
  EMPLOYMENT_TYPE_LABELS,
  WORK_MODE_LABELS,
  formatPostedDate,
  formatSalary,
  getAllJobSlugs,
  getCategories,
  getJobBySlug,
  getRelatedJobs,
} from "@/lib/jobs";

export async function generateStaticParams() {
  const slugs = await getAllJobSlugs();
  return slugs.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<"/jobs/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const job = await getJobBySlug(slug);
  if (!job) return { title: "Role not found" };
  return { title: job.title, description: job.summary };
}

function Section({ title, items }: { title: string; items: string[] }) {
  return (
    <section className="mt-12">
      <h2 className="font-display text-2xl font-medium tracking-tight">{title}</h2>
      <ul className="star-list mt-4 space-y-3 leading-relaxed text-foreground/85">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </section>
  );
}

export default async function JobPage({ params }: PageProps<"/jobs/[slug]">) {
  const { slug } = await params;
  const job = await getJobBySlug(slug);
  if (!job) notFound();

  const [categories, related] = await Promise.all([getCategories(), getRelatedJobs(job, 2)]);
  const category = categories.find((c) => c.slug === job.categorySlug);
  const categoryNames = Object.fromEntries(categories.map((c) => [c.slug, c.name]));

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
            <div className="flex flex-wrap items-center gap-2">
              {category ? <Badge tone="pink">{category.name}</Badge> : null}
              <Badge tone={WORK_MODE_TONES[job.workMode]}>{WORK_MODE_LABELS[job.workMode]}</Badge>
              <Badge>{EMPLOYMENT_TYPE_LABELS[job.employmentType]}</Badge>
            </div>
            <h1 className="font-display mt-5 text-4xl font-medium leading-[1.05] tracking-tight sm:text-6xl">
              {job.title}
            </h1>
            <p className="eyebrow mt-4 !tracking-[0.14em]">{job.company}</p>
            <p className="mt-2 text-muted">
              {job.location} · Posted {formatPostedDate(job.postedAt)}
            </p>
          </header>

          <section className="mt-10">
            <h2 className="font-display text-2xl font-medium tracking-tight">About the role</h2>
            <p className="mt-4 text-lg leading-relaxed text-foreground/85">{job.overview}</p>
          </section>

          <Section title="What you'll do" items={job.responsibilities} />
          <Section title="What they're looking for" items={job.requirements} />
          {job.niceToHave?.length ? <Section title="Nice to have" items={job.niceToHave} /> : null}
          <Section title="Benefits" items={job.benefits} />

          <section id="apply" className="glass relative mt-14 overflow-hidden rounded-3xl p-8">
            <Sparkle size={18} color="var(--pink)" className="absolute right-6 top-6" />
            <Sparkle size={11} color="var(--sky)" delay={1.2} className="absolute right-14 top-12" />
            <h2 className="font-display text-2xl font-medium tracking-tight">Apply</h2>
            <p className="mt-2 text-muted">Applications for this role are handled by {job.company}.</p>
            <a href={job.applyUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary mt-5">
              Apply at {job.company} ↗
            </a>
          </section>
        </article>

        {/* Sidebar summary */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="glass rounded-3xl p-6">
            <h2 className="eyebrow">Role summary</h2>
            <dl className="mt-5 space-y-4 text-sm">
              <div>
                <dt className="text-muted">Company</dt>
                <dd className="font-medium">{job.company}</dd>
              </div>
              <div>
                <dt className="text-muted">Area</dt>
                <dd className="font-medium">{category?.name ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-muted">Employment type</dt>
                <dd className="font-medium">{EMPLOYMENT_TYPE_LABELS[job.employmentType]}</dd>
              </div>
              <div>
                <dt className="text-muted">Work mode</dt>
                <dd className="font-medium">{WORK_MODE_LABELS[job.workMode]}</dd>
              </div>
              <div>
                <dt className="text-muted">Location</dt>
                <dd className="font-medium">{job.location}</dd>
              </div>
              {job.salary ? (
                <div>
                  <dt className="text-muted">Compensation</dt>
                  <dd className="font-medium">{formatSalary(job.salary)}</dd>
                </div>
              ) : null}
            </dl>
            <a
              href={job.applyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary mt-6 w-full"
            >
              Apply for this role ↗
            </a>
          </div>
        </aside>
      </div>

      {/* Related roles */}
      {related.length > 0 ? (
        <section className="mt-20">
          <h2 className="font-display text-2xl font-medium tracking-tight">
            More in {category?.name ?? "this area"}
          </h2>
          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            {related.map((r) => (
              <JobCard key={r.id} job={r} categoryName={categoryNames[r.categorySlug]} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
