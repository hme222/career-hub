import { SectionHeading } from "@/components/section-heading";
import type { Profile } from "@/lib/profile/schema";
import { FIELD_KEYS, type FieldKey } from "@/lib/profile/schema";
import { Card } from "../dashboard/visuals";
import { saveOwnerFields, saveStandardFields } from "./actions";

/** Form field name -> profile key, so a missing key can link to its input. */
const FIELD_FOR_KEY: Partial<Record<FieldKey, string>> = {
  firstName: "firstName",
  lastName: "lastName",
  email: "email",
  phone: "phone",
  city: "city",
  linkedinUrl: "linkedinUrl",
  portfolioUrl: "portfolioUrl",
  fieldOfStudy: "fieldOfStudy",
  streetAddress: "streetAddress",
  postalCode: "postalCode",
  graduationDate: "graduationDate",
  workAuthorization: "workAuthorization",
  needsSponsorship: "needsSponsorship",
  salaryExpectation: "salaryExpectation",
  startDate: "startDate",
  noticePeriod: "noticePeriod",
};

const KEY_LABEL: Record<FieldKey, string> = {
  firstName: "First name",
  lastName: "Last name",
  fullName: "Full name",
  email: "Email",
  phone: "Phone",
  city: "City",
  linkedinUrl: "LinkedIn",
  portfolioUrl: "Portfolio",
  school: "School",
  degree: "Degree",
  fieldOfStudy: "Field of study",
  currentTitle: "Current title",
  currentEmployer: "Current employer",
  streetAddress: "Street address",
  postalCode: "Postal code",
  graduationDate: "Graduation date",
  workAuthorization: "Work authorization",
  needsSponsorship: "Needs sponsorship",
  salaryExpectation: "Salary expectation",
  startDate: "Earliest start date",
  noticePeriod: "Notice period",
};

function Field({
  label,
  name,
  value,
  hint,
  missing,
  wide,
}: {
  label: string;
  name: string;
  value?: string;
  hint?: string;
  missing: Set<string>;
  wide?: boolean;
}) {
  const needed = missing.has(name);
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <label htmlFor={`f-${name}`} className="flex items-baseline justify-between gap-2 text-sm font-medium">
        <span>{label}</span>
        {needed ? <span className="badge badge-peach">Needed</span> : null}
      </label>
      <input
        id={`f-${name}`}
        name={name}
        defaultValue={value ?? ""}
        autoComplete="off"
        maxLength={500}
        aria-describedby={hint ? `h-${name}` : undefined}
        className="field mt-1"
      />
      {hint ? (
        <p id={`h-${name}`} className="mt-1 text-xs text-[var(--muted)]">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="border-0 p-0">
      <legend className="mb-3 text-sm font-medium text-[var(--muted)]">{title}</legend>
      <div className="grid gap-4">{children}</div>
    </fieldset>
  );
}

function SaveRow({ note }: { note: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-xs text-[var(--muted)]">{note}</p>
      <button className="btn btn-primary">Save</button>
    </div>
  );
}

export function ProfileUI({ profile, missingKeys }: { profile: Profile; missingKeys: FieldKey[] }) {
  const id = profile.identity;
  const edu = profile.education[0];
  const missing = new Set(missingKeys.map((k) => FIELD_FOR_KEY[k]).filter((n): n is string => Boolean(n)));
  const total = FIELD_KEYS.length;
  const filled = total - missingKeys.length;
  const pct = Math.round((filled / total) * 100);

  return (
    <div className="mx-auto max-w-2xl px-4 py-14 sm:px-6 sm:py-20">
      <SectionHeading eyebrow="Private · stays on this Mac" title="Your profile" as="h1" />
      <p className="mt-4 text-[var(--muted)]">
        Fill this in once. The agent can read the standard details. The private ones are used only on a page it has checked is the real employer.
      </p>

      <div className="glass mt-8 rounded-3xl p-6">
        <p className="flex items-baseline justify-between">
          <span className="font-medium">
            {id.firstName} {id.lastName}
          </span>
          <span className="text-sm text-[var(--muted)]">
            {filled} of {total} filled
          </span>
        </p>
        <div
          role="progressbar"
          aria-label="Profile completeness"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          className="mt-3 h-2.5 rounded-full bg-[var(--glass)]"
        >
          <div className="h-full rounded-full" style={{ width: `${pct}%`, background: "var(--iri)" }} />
        </div>
        {missingKeys.length ? (
          <p className="mt-4 text-sm text-[var(--muted)]">
            Still needed:{" "}
            {missingKeys.map((k, i) => {
              const name = FIELD_FOR_KEY[k];
              return (
                <span key={k}>
                  {i ? ", " : ""}
                  {name ? (
                    <a href={`#f-${name}`} className="underline">
                      {KEY_LABEL[k]}
                    </a>
                  ) : (
                    <span title="Filled in from your resume details, not typed here">{KEY_LABEL[k]}</span>
                  )}
                </span>
              );
            })}
            .
          </p>
        ) : (
          <p className="mt-4 text-sm text-[var(--muted)]">Nothing missing. 🎉</p>
        )}
      </div>

      <form action={saveStandardFields} className="mt-10">
        <Card title="Standard details" subtitle="Safe for the agent to read and show in chat.">
          <div className="grid gap-8">
            <Group title="Who you are">
              <Field label="First name" name="firstName" value={id.firstName} missing={missing} />
              <Field label="Last name" name="lastName" value={id.lastName} missing={missing} />
              <Field label="Headline" name="headline" value={id.headline} hint="The role you want, in one line." missing={missing} />
            </Group>
            <Group title="How to reach you">
              <Field label="Email" name="email" value={id.email} missing={missing} />
              <Field label="Phone" name="phone" value={id.phone} missing={missing} />
              <Field label="City" name="city" value={id.city} missing={missing} />
            </Group>
            <Group title="Online">
              <Field label="LinkedIn" name="linkedinUrl" value={id.linkedinUrl} hint="Start with https://" missing={missing} />
              <Field label="Portfolio" name="portfolioUrl" value={id.portfolioUrl} hint="Start with https://" missing={missing} />
            </Group>
            <Group title="Education">
              <Field
                label="Field of study"
                name="fieldOfStudy"
                value={edu?.fieldOfStudy}
                hint={edu ? `For your ${edu.degree}, ${edu.school}` : undefined}
                missing={missing}
              />
            </Group>
            <SaveRow note="A blank required field keeps its current value." />
          </div>
        </Card>
      </form>

      <form action={saveOwnerFields} className="mt-10">
        <Card title="Private details" subtitle="Stays on this Mac. Never type these into chat.">
          <div className="grid gap-8">
            <Group title="Address">
              <Field label="Street address" name="streetAddress" value={profile.owner.streetAddress} missing={missing} />
              <Field label="Postal code" name="postalCode" value={profile.owner.postalCode} missing={missing} />
            </Group>
            <Group title="Work eligibility and timing">
              <Field label="Work authorization" name="workAuthorization" value={profile.owner.workAuthorization} missing={missing} />
              <Field label="Needs sponsorship" name="needsSponsorship" value={profile.owner.needsSponsorship} hint="Yes or No" missing={missing} />
              <Field label="Earliest start date" name="startDate" value={profile.owner.startDate} missing={missing} />
              <Field label="Notice period" name="noticePeriod" value={profile.owner.noticePeriod} hint="For example: 2 weeks, or available now" missing={missing} />
            </Group>
            <Group title="Pay">
              <Field label="Salary expectation" name="salaryExpectation" value={profile.owner.salaryExpectation} missing={missing} />
            </Group>
            <Group title="Education dates">
              <Field
                label="Graduation date"
                name="graduationDate"
                value={edu?.graduationDate}
                hint={edu ? `For your ${edu.degree}` : undefined}
                missing={missing}
              />
            </Group>
            <SaveRow note="An empty private field is cleared when you save." />
          </div>
        </Card>
      </form>

      <p className="mt-10 text-sm text-[var(--muted)]">
        <span aria-hidden className="mr-1">🔒</span>
        Never stored here: veteran, gender, race, disability, and similar answers. You answer those on each application.
      </p>
    </div>
  );
}
