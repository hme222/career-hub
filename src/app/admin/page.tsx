import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { SectionHeading } from "@/components/section-heading";
import { googleConfigured } from "@/lib/dashboard/gmail";
import { isOwnerSignedIn } from "@/lib/dashboard/session";
import { makeAdminClient } from "@/lib/admin/client";
import { loadFriendsPage } from "@/lib/admin/friends";
import { hubMode } from "@/lib/hosted/mode";
import { FriendsView } from "./friends-view";

export const metadata: Metadata = { title: "Friends", robots: { index: false, follow: false } };

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-xl px-6 py-24">
      <SectionHeading eyebrow="Private" title="Friends" as="h1" />
      {children}
    </div>
  );
}

async function AdminView() {
  await connection();
  // The proxy already 404s /admin outside the owner hub; this keeps it so if that ever changes.
  if (hubMode() !== "owner") notFound();
  if (!(await isOwnerSignedIn())) {
    return (
      <Shell>
        <p className="mt-4 text-[var(--muted)]">Owner only. Sign in with the Google account that owns this hub.</p>
        <a href="/api/auth/google" className="btn btn-primary mt-6">
          {googleConfigured() ? "Sign in with Google" : "Set up Google sign-in"}
        </a>
      </Shell>
    );
  }

  const page = await loadFriendsPage({ env: process.env, makeClient: makeAdminClient, now: new Date() });
  if (page.kind === "setup") {
    return (
      <Shell>
        <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          Not set up yet. Add {page.missing.join(" and ")} to .env.local, then restart the dev server.
        </p>
      </Shell>
    );
  }
  if (page.kind === "error") {
    return (
      <Shell>
        <p role="alert" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          Couldn&apos;t load friends just now (step: {page.step}).{" "}
          <a href="/admin" className="font-medium underline">Reload</a>
        </p>
      </Shell>
    );
  }
  return <FriendsView month={page.month} data={page.data} />;
}

export default function AdminPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-5xl px-6 py-16 text-sm text-[var(--muted)]">Loading…</div>}>
      <AdminView />
    </Suspense>
  );
}
