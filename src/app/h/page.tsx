import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { SectionHeading } from "@/components/section-heading";
import { jobFlags, sortJobs } from "@/lib/hosted/jobs-view";
import { emptyProfile, missingProfileFields } from "@/lib/hosted/profile";
import { hostedContext, todayIso } from "./deps";
import { FlagBadges, Loading } from "./ui";

async function HomeView() {
  await connection(); // request-time page: the session decides what it shows
  const { user, stores } = await hostedContext();
  const [profile, jobs] = await Promise.all([stores.profile.get(user.id), stores.pipeline.list(user.id)]);
  const today = todayIso();
  const open = jobs.filter((j) => j.stage !== "closed");
  const attention = sortJobs(open, today).filter((j) => {
    const f = jobFlags(j, today);
    return f.followUp || f.stale;
  });
  const missing = missingProfileFields(profile ?? emptyProfile(user.email));
  const name = profile?.identity.firstName?.trim();

  return (
    <>
      <SectionHeading eyebrow="Your hub" title={name ? `Welcome, ${name}` : "Welcome to your hub"} as="h1" />
      <p className="mt-4 max-w-prose text-lg text-[var(--muted)]">Your profile, your job list and your questions live here. Other friends using this hub can&apos;t see them. Hillary runs the hub, and when you use an AI feature, the text that feature needs is sent to Anthropic to write the answer.</p>

      <section aria-labelledby="attention-h" className="glass mt-10 rounded-3xl p-6 sm:p-8">
        <h2 id="attention-h" className="font-display text-2xl font-medium">Needs a look</h2>
        {attention.length ? (
          <ul className="mt-4 grid gap-3">
            {attention.slice(0, 5).map((j) => (
              <li key={j.id} className="flex flex-wrap items-center justify-between gap-2">
                <Link href={`/h/jobs/${j.id}`} className="font-medium underline-offset-4 hover:underline">
                  {j.title} <span className="font-normal text-[var(--muted)]">at {j.company}</span>
                </Link>
                <FlagBadges flags={jobFlags(j, today)} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-[var(--muted)]">
            {open.length ? "Nothing is waiting on a follow-up, and nothing has gone quiet." : "No open jobs yet. Add one from the posting text and it will show up here."}
          </p>
        )}
      </section>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <section aria-labelledby="profile-h" className="glass rounded-3xl p-6">
          <h2 id="profile-h" className="font-display text-xl font-medium">Profile</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">
            {missing.length ? `${missing.length} basic ${missing.length === 1 ? "detail is" : "details are"} still empty.` : "Your basics are filled in."}
          </p>
          <Link href="/h/profile" className="btn btn-ghost mt-4">{missing.length ? "Finish your profile" : "Review your profile"}</Link>
        </section>
        <section aria-labelledby="jobs-h" className="glass rounded-3xl p-6">
          <h2 id="jobs-h" className="font-display text-xl font-medium">Jobs</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">
            {open.length} open, {jobs.length - open.length} closed.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/h/jobs" className="btn btn-ghost">Your jobs</Link>
            <Link href="/h/jobs/new" className="btn btn-primary">Add a job</Link>
          </div>
        </section>
        <section aria-labelledby="check-h" className="glass rounded-3xl p-6">
          <h2 id="check-h" className="font-display text-xl font-medium">Fit check</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">Paste a posting to see how it lines up with your profile before you spend an application.</p>
          <Link href="/h/check" className="btn btn-ghost mt-4">Check a posting</Link>
        </section>
        <section aria-labelledby="chat-h" className="glass rounded-3xl p-6">
          <h2 id="chat-h" className="font-display text-xl font-medium">Ask your hub</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">Ask questions about your own job list.</p>
          <Link href="/h/chat" className="btn btn-ghost mt-4">Ask a question</Link>
        </section>
      </div>
    </>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<Loading />}>
      <HomeView />
    </Suspense>
  );
}
