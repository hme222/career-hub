import { connection } from "next/server";
import { Suspense } from "react";
import { SectionHeading } from "@/components/section-heading";
import { FIELD_KEYS, FIELD_TIERS } from "@/lib/profile/schema";
import { emptyProfile, missingProfileFields } from "@/lib/hosted/profile";
import { hostedContext } from "../deps";
import { Loading } from "../ui";
import { ProfileForm } from "./profile-form";

const TOTAL = FIELD_KEYS.filter((k) => FIELD_TIERS[k] === "standard" && k !== "fullName").length;

async function ProfileView() {
  await connection(); // request-time page: the session decides what it shows
  const { user, stores } = await hostedContext();
  const profile = (await stores.profile.get(user.id)) ?? emptyProfile(user.email);
  return <ProfileForm profile={profile} missingCount={missingProfileFields(profile).length} totalCount={TOTAL} />;
}

export default function ProfilePage() {
  return (
    <>
      <SectionHeading eyebrow="Private to you" title="Your profile" as="h1" />
      <p className="mt-4 max-w-prose text-[var(--muted)]">
        Your fit checks use your skills and job titles. This page keeps your name, education and experience; it does not ask for addresses, work
        authorization, pay or any ID numbers.
      </p>
      <Suspense fallback={<Loading />}>
        <ProfileView />
      </Suspense>
    </>
  );
}
