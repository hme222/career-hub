import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { JobCard } from "@/components/job-card";
import { SectionHeading } from "@/components/section-heading";
import { Sparkle, SparkleField } from "@/components/sparkle";
import { beliefsReady, coreBeliefs, mission, missionReady, siteConfig } from "@/content/site";
import { isOwnerSignedIn } from "@/lib/dashboard/session";
import { getCategories, getCategoryCounts, getFeaturedJobs } from "@/lib/jobs";

async function HomeContent() {
  await connection();
  const [categories, counts, featured, owner] = await Promise.all([
    getCategories(),
    getCategoryCounts(),
    getFeaturedJobs(3),
    isOwnerSignedIn(),
  ]);
  const categoryNames = Object.fromEntries(categories.map((c) => [c.slug, c.name]));
  const totalRoles = Object.values(counts).reduce((sum, n) => sum + n, 0);

  // Italicise + gradient the last word of the tagline ("Find work that *matters.*").
  const taglineWords = siteConfig.tagline.split(" ");
  const lastWord = taglineWords.pop();

  return (
    <>
      {/* Hero */}
      <section className="relative isolate overflow-hidden">
        <div aria-hidden="true" className="tech-grid absolute inset-0 -z-10" />
        <SparkleField />

        <div className="mx-auto grid w-full max-w-6xl items-center gap-10 px-4 pb-20 pt-16 sm:px-6 sm:pb-28 sm:pt-24 lg:grid-cols-[1.25fr_0.75fr]">
          <div>
            <p className="eyebrow flex items-center gap-2">
              <Sparkle size={10} color="var(--accent)" duration={4} />
              UX · product design · UX research
            </p>
            <h1 className="font-display mt-5 text-5xl font-medium leading-[1.02] tracking-tight sm:text-7xl">
              {taglineWords.join(" ")} <span className="iri-text italic">{lastWord}</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted">{siteConfig.description}</p>

            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/jobs" className="btn btn-primary">
                View open roles
              </Link>
              {beliefsReady ? (
                <Link href="#beliefs" className="btn btn-ghost">
                  Core beliefs
                </Link>
              ) : null}
              {/* Owner-only: shown only when Hillary is signed in, never to visitors. */}
              {owner ? (
                <>
                  <Link href="/dashboard" className="btn btn-ghost">
                    My hub
                  </Link>
                  <Link href="/profile" className="btn btn-ghost">
                    Edit my profile
                  </Link>
                </>
              ) : null}
            </div>

            <ul className="mt-8 flex flex-wrap gap-2" aria-label="Browse by area">
              {categories.map((category) => (
                <li key={category.slug}>
                  <Link href={`/jobs?category=${category.slug}`} className="chip">
                    {category.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Decorative holographic orb: nothing in here is content. */}
          <div aria-hidden="true" className="relative mx-auto aspect-square w-60 sm:w-80 lg:w-full lg:max-w-sm">
            <div className="orb float">
              <div className="glitter" />
            </div>
            <Sparkle size={26} color="var(--butter)" className="absolute left-[2%] top-[14%]" />
            <Sparkle size={16} color="var(--pink)" delay={1.1} className="absolute right-[4%] top-[6%]" />
            <Sparkle size={20} color="var(--sky)" delay={0.5} className="absolute bottom-[10%] right-[2%]" />
            <div className="glass absolute -bottom-2 left-0 rounded-2xl bg-background/85 px-4 py-2.5 text-sm">
              <span className="eyebrow block">Open now</span>
              <span className="font-display text-xl font-medium">{totalRoles} roles</span>
            </div>
          </div>
        </div>
      </section>

      {/* Mission: hidden until the copy is real (src/content/site.ts). */}
      {missionReady ? (
      <section id="mission" className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
        <div className="glass relative overflow-hidden rounded-[2rem] p-8 sm:p-12">
          <SparkleField
            stars={[
              { top: "12%", left: "94%", size: 16, color: "var(--pink)", delay: 0.3 },
              { top: "78%", left: "96%", size: 10, color: "var(--mint)", delay: 1.4 },
              { top: "88%", left: "52%", size: 12, color: "var(--lilac)", delay: 0.9 },
            ]}
          />
          <p className="eyebrow flex items-center gap-2">
            <Sparkle size={10} color="var(--accent)" duration={4} />
            {mission.heading}
          </p>
          <p className="font-display mt-4 max-w-3xl text-2xl font-normal leading-snug sm:text-4xl">
            {mission.statement}
          </p>
        </div>
      </section>
      ) : null}

      {/* Core beliefs: hidden until the copy is real. */}
      {beliefsReady ? (
      <section id="beliefs" className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
        <SectionHeading eyebrow="What guides this board" title="Core beliefs" />
        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          {coreBeliefs.map((belief, i) => (
            <li key={belief.title} className="glass rounded-3xl p-6">
              <span className="eyebrow">{String(i + 1).padStart(2, "0")}</span>
              <h3 className="font-display mt-2 text-2xl font-medium tracking-tight">{belief.title}</h3>
              <p className="mt-2 leading-relaxed text-muted">{belief.description}</p>
            </li>
          ))}
        </ul>
      </section>
      ) : null}

      {/* Browse by category */}
      <section className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
        <div className="flex items-end justify-between gap-4">
          <SectionHeading eyebrow="Areas" title="Browse by area" />
          <Link href="/jobs" className="shrink-0 text-sm text-muted hover:text-foreground">
            All roles →
          </Link>
        </div>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          {categories.map((category) => {
            const count = counts[category.slug] ?? 0;
            return (
              <li key={category.slug}>
                <Link
                  href={`/jobs?category=${category.slug}`}
                  className="glass iri-ring block h-full rounded-3xl p-6 transition-transform duration-300 hover:-translate-y-1 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="font-display text-2xl font-medium tracking-tight">{category.name}</h3>
                    <span className="eyebrow shrink-0">
                      {count} {count === 1 ? "role" : "roles"}
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-muted">{category.description}</p>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Featured roles */}
      <section className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
        <SectionHeading eyebrow="From the UX Jobs board" title="Newest roles" />
        <div className="mt-8 grid gap-4 lg:grid-cols-3">
          {featured.map((job) => (
            <JobCard key={job.id} job={job} categoryName={categoryNames[job.categorySlug]} />
          ))}
        </div>
        <div className="mt-8">
          <Link href="/jobs" className="btn btn-ghost">
            See all open roles
          </Link>
        </div>
      </section>
    </>
  );
}

export default function Home() {
  // The roles are read from the cached UX Jobs board at request time, so the page streams in behind Suspense.
  return (
    <Suspense fallback={null}>
      <HomeContent />
    </Suspense>
  );
}
