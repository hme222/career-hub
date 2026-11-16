import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { SectionHeading } from "@/components/section-heading";
import { googleConfigured } from "@/lib/dashboard/gmail";
import { isOwnerSignedIn } from "@/lib/dashboard/session";
import { stat } from "node:fs/promises";
import { DEFAULT_PROFILE_PATH, missingFields, ProfileError, readProfile } from "@/lib/profile/store";
import { ProfileUI } from "./profile-ui";

export const metadata: Metadata = { title: "Profile", robots: { index: false, follow: false } };

async function ProfileView() {
  await connection();
  if (!(await isOwnerSignedIn())) {
    return (
      <div className="mx-auto max-w-xl px-6 py-24">
        <SectionHeading eyebrow="Private" title="Profile" as="h1" />
        <p className="mt-4 text-[var(--muted)]">Owner only. Sign in with the Google account that owns this hub.</p>
        <a href="/api/auth/google" className="btn btn-primary mt-6">
          {googleConfigured() ? "Sign in with Google" : "Set up Google sign-in"}
        </a>
      </div>
    );
  }

  let profile;
  try {
    profile = await readProfile();
  } catch (e) {
    const msg = e instanceof ProfileError ? e.message : "The profile could not be read.";
    return (
      <div className="mx-auto max-w-xl px-6 py-24">
        <SectionHeading eyebrow="Private" title="Profile" as="h1" />
        <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{msg}</p>
      </div>
    );
  }

  const savedAt = await stat(DEFAULT_PROFILE_PATH).then((x) => x.mtime.toISOString()).catch(() => null);
  return <ProfileUI profile={profile} missingKeys={missingFields(profile)} savedAt={savedAt} />;
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-4xl px-6 py-16 text-sm text-[var(--muted)]">Loading…</div>}>
      <ProfileView />
    </Suspense>
  );
}
