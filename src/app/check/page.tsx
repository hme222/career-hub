import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { SectionHeading } from "@/components/section-heading";
import { aiConfigured } from "@/lib/ai/ask-claude";
import { googleConfigured } from "@/lib/dashboard/gmail";
import { isOwnerSignedIn } from "@/lib/dashboard/session";
import { CheckForm } from "./check-form";

export const metadata: Metadata = { title: "Check a job", robots: { index: false, follow: false } };

async function CheckView() {
  await connection();
  if (!(await isOwnerSignedIn())) {
    return (
      <div className="mx-auto max-w-xl px-6 py-24">
        <SectionHeading eyebrow="Private" title="Check a job" as="h1" />
        <p className="mt-4 text-[var(--muted)]">Owner only. Sign in with the Google account that owns this hub.</p>
        <a href="/api/auth/google" className="btn btn-primary mt-6">{googleConfigured() ? "Sign in with Google" : "Set up Google sign-in"}</a>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-3xl px-4 py-14 sm:px-8 sm:py-20">
      <SectionHeading eyebrow="Private · runs on this Mac" title="Is this job worth it?" as="h1" />
      <p className="mt-4 max-w-prose text-lg text-[var(--muted)]">
        Paste a job link or the posting text. You get the chance of a reply, how well your background fits, the checks a recruiter makes first, and what to do next.
      </p>
      <p className="mt-2 text-sm text-[var(--muted)]"><a href="/dashboard" className="underline">Back to the dashboard</a></p>
      <div className="mt-8">
        <CheckForm aiReady={aiConfigured()} />
      </div>
    </div>
  );
}

export default function CheckPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-3xl px-6 py-16 text-sm text-[var(--muted)]">Loading…</div>}>
      <CheckView />
    </Suspense>
  );
}
