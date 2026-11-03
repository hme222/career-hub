import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { SectionHeading } from "@/components/section-heading";
import { googleConfigured } from "@/lib/dashboard/gmail";
import { isOwnerSignedIn } from "@/lib/dashboard/session";
import { FIELD_TIERS } from "@/lib/profile/schema";
import { missingFields, ProfileError, readProfile } from "@/lib/profile/store";
import { saveOwnerFields, saveStandardFields } from "./actions";

export const metadata: Metadata = { title: "Profile", robots: { index: false, follow: false } };

const inputClass = "mt-1 w-full rounded-xl border border-black/10 bg-white px-3 py-2 text-sm";

function Field({ label, name, value, hint }: { label: string; name: string; value?: string; hint?: string }) {
  return (
    <label className="block text-sm">
      <span className="font-medium">{label}</span>
      {hint ? <span className="ml-2 text-black/50">{hint}</span> : null}
      <input name={name} defaultValue={value ?? ""} autoComplete="off" maxLength={500} className={inputClass} />
    </label>
  );
}

function Card({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-black/5 bg-white/70 p-6 shadow-sm backdrop-blur">
      <h2 className="font-display text-xl font-medium">{title}</h2>
      {note ? <p className="mt-1 text-sm text-black/60">{note}</p> : null}
      <div className="mt-4 space-y-3">{children}</div>
    </section>
  );
}

function Save() {
  return <button className="rounded-full bg-black px-5 py-2 text-sm text-white">Save</button>;
}

async function ProfileView() {
  await connection();
  if (!(await isOwnerSignedIn())) {
    return (
      <main className="mx-auto max-w-xl px-6 py-24">
        <SectionHeading eyebrow="Private" title="Profile" as="h1" />
        <p className="mt-4 text-black/70">Owner only. Sign in with the Google account that owns this hub.</p>
        <a href="/api/auth/google" className="mt-6 inline-block rounded-full bg-black px-5 py-2.5 text-sm text-white">
          {googleConfigured() ? "Sign in with Google" : "Set up Google sign-in"}
        </a>
      </main>
    );
  }

  let profile;
  try {
    profile = await readProfile();
  } catch (e) {
    const msg = e instanceof ProfileError ? e.message : "The profile could not be read.";
    return (
      <main className="mx-auto max-w-xl px-6 py-24">
        <SectionHeading eyebrow="Private" title="Profile" as="h1" />
        <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{msg}</p>
      </main>
    );
  }

  const id = profile.identity;
  const edu = profile.education[0];
  const missing = missingFields(profile);

  return (
    <main className="mx-auto max-w-4xl px-6 py-16">
      <SectionHeading eyebrow="Private · owner only" title="Profile" as="h1" />
      <p className="mt-3 max-w-2xl text-sm text-black/70">
        Enter these once. The agent reads standard details; private details are filled only on a page it has verified, and
        veteran, gender, race, disability and similar answers are never stored here: you answer those each time.
      </p>

      <div className="mt-8 space-y-6">
        <Card title="Still needs you" note={missing.length ? undefined : "Nothing missing."}>
          {missing.length ? (
            <ul className="flex flex-wrap gap-2 text-xs">
              {missing.map((k) => (
                <li key={k} className="rounded-full bg-black/5 px-3 py-1">
                  {k} <span className="text-black/50">({FIELD_TIERS[k]})</span>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>

        <form action={saveStandardFields}>
          <Card title="Standard details" note="Safe for the agent to read and show in chat.">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="First name" name="firstName" value={id.firstName} />
              <Field label="Last name" name="lastName" value={id.lastName} />
              <Field label="Email" name="email" value={id.email} />
              <Field label="Phone" name="phone" value={id.phone} />
              <Field label="City" name="city" value={id.city} />
              <Field label="Headline" name="headline" value={id.headline} hint="the role you want" />
              <Field label="LinkedIn" name="linkedinUrl" value={id.linkedinUrl} hint="https://" />
              <Field label="Portfolio" name="portfolioUrl" value={id.portfolioUrl} hint="https://" />
              <Field label="Field of study" name="fieldOfStudy" value={edu?.fieldOfStudy} hint={edu ? `for your ${edu.degree}, ${edu.school}` : undefined} />
            </div>
            <Save />
          </Card>
        </form>

        <form action={saveOwnerFields}>
          <Card title="Private details" note="Stored only on this Mac. Filled only on a page the agent has verified. Never type these into chat.">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Street address" name="streetAddress" value={profile.owner.streetAddress} />
              <Field label="Postal code" name="postalCode" value={profile.owner.postalCode} />
              <Field label="Graduation date" name="graduationDate" value={edu?.graduationDate} hint={edu ? `for your ${edu.degree}` : undefined} />
              <Field label="Work authorization" name="workAuthorization" value={profile.owner.workAuthorization} />
              <Field label="Needs sponsorship" name="needsSponsorship" value={profile.owner.needsSponsorship} hint="Yes or No" />
              <Field label="Salary expectation" name="salaryExpectation" value={profile.owner.salaryExpectation} />
              <Field label="Earliest start date" name="startDate" value={profile.owner.startDate} />
              <Field label="Notice period" name="noticePeriod" value={profile.owner.noticePeriod} hint="For example: 2 weeks, or available now" />
            </div>
            <Save />
          </Card>
        </form>
      </div>
    </main>
  );
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-4xl px-6 py-16 text-sm text-black/60">Loading…</main>}>
      <ProfileView />
    </Suspense>
  );
}
