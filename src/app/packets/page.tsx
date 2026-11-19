import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { SectionHeading } from "@/components/section-heading";
import { googleConfigured } from "@/lib/dashboard/gmail";
import { isOwnerSignedIn } from "@/lib/dashboard/session";
import { openPipeline } from "@/lib/jobs/pipeline";
import { listPackets } from "@/lib/packets/packets";
import { splitPackets } from "@/lib/packets/status";
import { AskDock } from "../dashboard/ask-dock";
import { Card } from "../dashboard/visuals";
import { PacketCard } from "./packet-card";

export const metadata: Metadata = { title: "Review before applying", robots: { index: false, follow: false } };

async function PacketsView() {
  await connection();
  if (!(await isOwnerSignedIn())) {
    return (
      <div className="mx-auto max-w-xl px-6 py-24">
        <SectionHeading eyebrow="Private" title="Review before applying" as="h1" />
        <p className="mt-4 text-[var(--muted)]">Owner only. Sign in with the Google account that owns this hub.</p>
        <a href="/api/auth/google" className="btn btn-primary mt-6">{googleConfigured() ? "Sign in with Google" : "Set up Google sign-in"}</a>
      </div>
    );
  }
  const all = await listPackets();
  const db = openPipeline();
  const records = db.list();
  db.close();
  const { review: packets, applied } = splitPackets(all, records);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="mx-auto max-w-4xl px-4 py-14 sm:px-8 sm:py-20">
      <SectionHeading eyebrow="Private · drafts only" title="Review before applying" as="h1" />
      <p className="mt-4 max-w-prose text-lg text-[var(--muted)]">
        For each job: an honest fit read, the requirement scorecard, the pushback to expect, a cover letter, and the resume text. Highlighted [YOURS] notes need a sentence only you can write.
      </p>
      <p className="mt-2 text-sm text-[var(--muted)]"><a href="/dashboard" className="underline">Back to the dashboard</a></p>
      {packets.length ? (
        <>
          <ul className="mt-8 flex flex-wrap gap-2">
            {packets.map((p) => <li key={p.slug}><a href={`#${p.slug}`} className="chip">{p.title.split(" (")[0]}</a></li>)}
          </ul>
          <div className="mt-10 grid gap-8">{packets.map((p) => <PacketCard key={p.slug} p={p} today={today} />)}</div>
        </>
      ) : (
        <Card title={all.length ? "Nothing left to review" : "No packets yet"} className="mt-8"><p className="text-[var(--muted)]">{all.length ? "Every packet you have is for a job you already applied to." : "Ask for a packet for a job and it will appear here."}</p></Card>
      )}
      {applied.length ? (
        <details className="glass mt-10 rounded-3xl p-5">
          <summary className="cursor-pointer font-medium">Applied ({applied.length})</summary>
          <ul className="mt-3 divide-y divide-[var(--glass-border)]">
            {applied.map((p) => (
              <li key={p.slug} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span className="font-medium">{p.title}</span>
                <span className="badge badge-mint">Applied{p.appliedOn ? ` ${p.appliedOn}` : ""}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-[var(--muted)]">These stay in your pipeline and on the dashboard under Your jobs. Their packet files are kept in application-docs/packets.</p>
        </details>
      ) : null}
      <AskDock />
    </div>
  );
}

export default function PacketsPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-4xl px-6 py-16 text-sm text-[var(--muted)]">Loading…</div>}>
      <PacketsView />
    </Suspense>
  );
}
