"use client";

import { startTransition, useActionState, type FormEvent } from "react";
import type { Profile } from "@/lib/profile/schema";
import { expKey, MAX_EXPERIENCE_ROWS } from "@/lib/hosted/profile";
import { saveProfile, type ProfileState } from "./actions";

function Text({ name, label, value, hint, type = "text" }: { name: string; label: string; value?: string; hint?: string; type?: string }) {
  return (
    <div>
      <label htmlFor={`f-${name}`} className="text-sm font-medium">{label}</label>
      <input id={`f-${name}`} name={name} type={type} defaultValue={value ?? ""} maxLength={500} autoComplete="off" aria-describedby={hint ? `h-${name}` : undefined} className="field mt-1.5" />
      {hint ? <p id={`h-${name}`} className="mt-1 text-xs text-[var(--muted)]">{hint}</p> : null}
    </div>
  );
}

export function ProfileForm({ profile, missingCount, totalCount }: { profile: Profile; missingCount: number; totalCount: number }) {
  const [state, run, pending] = useActionState<ProfileState, FormData>(saveProfile, null);
  // Submitted by hand so React does not reset the fields after the action returns.
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => run(data));
  };
  const id = profile.identity;
  const edu = profile.education[0];
  const rows = Array.from({ length: Math.min(MAX_EXPERIENCE_ROWS, profile.experience.length + 2) }, (_, i) => profile.experience[i]);
  const filled = totalCount - missingCount;

  return (
    <form onSubmit={submit} className="mt-8 grid gap-8">
      <div className="glass rounded-3xl p-5">
        <label htmlFor="completeness" className="text-sm font-medium">Profile basics: {filled} of {totalCount} filled in</label>
        <progress id="completeness" value={filled} max={totalCount} className="mt-2 block h-2 w-full" />
      </div>

      <section aria-labelledby="g-who" className="glass grid gap-5 rounded-3xl p-6 sm:p-8">
        <h2 id="g-who" className="font-display text-2xl font-medium">Who you are</h2>
        <div className="grid gap-5 sm:grid-cols-2">
          <Text name="firstName" label="First name" value={id.firstName} />
          <Text name="lastName" label="Last name" value={id.lastName} />
        </div>
        <Text name="headline" label="Headline" value={id.headline} hint="The role you want, in one line." />
        <div className="grid gap-5 sm:grid-cols-2">
          <Text name="email" label="Email" value={id.email} type="email" />
          <Text name="phone" label="Phone" value={id.phone} type="tel" />
        </div>
        <Text name="city" label="City" value={id.city} />
        <div className="grid gap-5 sm:grid-cols-2">
          <Text name="linkedinUrl" label="LinkedIn" value={id.linkedinUrl} hint="Saved as text. Nothing here opens or reads the link." />
          <Text name="portfolioUrl" label="Portfolio" value={id.portfolioUrl} hint="Saved as text. Nothing here opens or reads the link." />
        </div>
      </section>

      <section aria-labelledby="g-edu" className="glass grid gap-5 rounded-3xl p-6 sm:p-8">
        <h2 id="g-edu" className="font-display text-2xl font-medium">Education</h2>
        <div className="grid gap-5 sm:grid-cols-3">
          <Text name="school" label="School" value={edu?.school} />
          <Text name="degree" label="Degree" value={edu?.degree} />
          <Text name="fieldOfStudy" label="Field of study" value={edu?.fieldOfStudy} />
        </div>
      </section>

      <section aria-labelledby="g-exp" className="glass grid gap-6 rounded-3xl p-6 sm:p-8">
        <h2 id="g-exp" className="font-display text-2xl font-medium">Experience</h2>
        <p className="-mt-2 text-sm text-[var(--muted)]">Most recent first. Leave a row empty to skip it, or clear a row to remove it.</p>
        {rows.map((r, i) => (
          <div key={i} role="group" aria-label={`Experience ${i + 1}`} className="grid gap-4 rounded-2xl bg-[var(--glass)] p-4 sm:grid-cols-2">
            <Text name={expKey(i, "employer")} label={`Employer ${i + 1}`} value={r?.employer} />
            <Text name={expKey(i, "title")} label={`Title ${i + 1}`} value={r?.title} />
            <Text name={expKey(i, "start")} label={`Start ${i + 1}`} value={r?.start} hint="For example: 2021 or Mar 2021" />
            <Text name={expKey(i, "end")} label={`End ${i + 1}`} value={r?.end} hint="Blank if this is your current role." />
            <Text name={expKey(i, "location")} label={`Location ${i + 1}`} value={r?.location} />
          </div>
        ))}
      </section>

      <section aria-labelledby="g-skills" className="glass grid gap-3 rounded-3xl p-6 sm:p-8">
        <h2 id="g-skills" className="font-display text-2xl font-medium">Skills</h2>
        <label htmlFor="f-skills" className="text-sm font-medium">Skills, separated by commas or new lines</label>
        <textarea id="f-skills" name="skills" rows={3} maxLength={500} defaultValue={(profile.skills ?? []).join(", ")} className="field rounded-2xl" />
      </section>

      <div className="glass sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-full px-5 py-3 shadow-lg">
        <p role="status" aria-live="polite" className={`text-sm ${state?.status === "error" ? "font-medium" : "text-[var(--muted)]"}`}>
          {state?.message ?? "Saves everything on this page."}
        </p>
        <button type="submit" disabled={pending} className="btn btn-primary">{pending ? "Saving…" : "Save changes"}</button>
      </div>
    </form>
  );
}
