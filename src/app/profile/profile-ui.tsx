import { SectionHeading } from "@/components/section-heading";
import type { Profile } from "@/lib/profile/schema";
import { FIELD_KEYS, FIELD_TIERS, type FieldKey } from "@/lib/profile/schema";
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
    <fieldset className="rounded-2xl bg-[var(--glass)] p-4">
      <legend className="px-1 text-xs font-medium uppercase tracking-widest text-[var(--muted)]">{title}</legend>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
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
  const initials = `${id.firstName?.[0] ?? ""}${id.lastName?.[0] ?? ""}`.toUpperCase();

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
      <SectionHeading eyebrow="Private · stays on this Mac" title="Your profile" as="h1" />
      <p className="mt-3 max-w-2xl text-sm text-[var(--muted)]">
        Enter these once. The agent reads the standard details; the private ones are filled only on a page it has verified.
      </p>

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-[19rem_1fr]">
        <aside className="grid gap-4 lg:sticky lg:top-24">
          <div className="glass rounded-3xl p-5">
            <div className="flex items-center gap-3">
              <span
                aria-hidden
                className="grid size-14 shrink-0 place-items-center rounded-full font-display text-xl font-semibold text-[#2a1f3d]"
                style={{ background: "var(--iri)" }}
              >
                {initials || "·"}
              </span>
              <div className="min-w-0">
                <p className="font-display text-xl font-medium leading-tight">
                  {id.firstName} {id.lastName}
                </p>
                <p className="text-xs text-[var(--muted)]">{id.headline || "Add a headline"}</p>
              </div>
            </div>
            <p className="mt-4 flex items-baseline justify-between text-sm">
              <span className="font-medium">Profile complete</span>
              <span className="text-[var(--muted)]">
                {filled} of {total}
              </span>
            </p>
            <div
              role="progressbar"
              aria-label="Profile completeness"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              className="mt-2 h-2.5 rounded-full bg-[var(--glass)]"
            >
              <div className="h-full rounded-full" style={{ width: `${pct}%`, background: "var(--iri)" }} />
            </div>
          </div>

          <Card title="Still needs you" emoji="📝">
            {missingKeys.length ? (
              <ul className="flex flex-wrap gap-2">
                {missingKeys.map((k) => {
                  const name = FIELD_FOR_KEY[k];
                  const chip = (
                    <>
                      {KEY_LABEL[k]}
                      <span className="text-[var(--muted)]"> · {FIELD_TIERS[k] === "private" ? "private" : "standard"}</span>
                    </>
                  );
                  return (
                    <li key={k}>
                      {name ? (
                        <a href={`#f-${name}`} className="chip">
                          {chip}
                        </a>
                      ) : (
                        <span className="chip" title="Filled in from your resume details, not typed here">
                          {chip}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-[var(--muted)]">Nothing missing. 🎉</p>
            )}
          </Card>

          <div className="glass rounded-3xl p-5 text-sm">
            <p className="font-medium">
              <span aria-hidden className="mr-1">🔒</span>Never stored here
            </p>
            <p className="mt-1 text-[var(--muted)]">
              Veteran, gender, race, disability, and similar answers. You answer those on each application.
            </p>
          </div>
        </aside>

        <div className="grid gap-6">
          <form action={saveStandardFields}>
            <Card title="Standard details" emoji="🪪" className="space-y-4">
              <p className="flex flex-wrap items-center gap-2">
                <span className="badge badge-mint">Safe to share in chat</span>
                <span className="text-xs text-[var(--muted)]">The agent can read and show these.</span>
              </p>
              <Group title="Who you are">
                <Field label="First name" name="firstName" value={id.firstName} missing={missing} />
                <Field label="Last name" name="lastName" value={id.lastName} missing={missing} />
                <Field label="Headline" name="headline" value={id.headline} hint="The role you want, in a line." missing={missing} wide />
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
                  wide
                />
              </Group>
              <SaveRow note="Blank required fields keep their current value." />
            </Card>
          </form>

          <form action={saveOwnerFields}>
            <Card title="Private details" emoji="🔐" className="space-y-4">
              <p className="flex flex-wrap items-center gap-2">
                <span className="badge badge-lilac">Stays on this Mac</span>
                <span className="text-xs text-[var(--muted)]">Filled only on a page the agent has verified. Never type these into chat.</span>
              </p>
              <Group title="Address">
                <Field label="Street address" name="streetAddress" value={profile.owner.streetAddress} missing={missing} wide />
                <Field label="Postal code" name="postalCode" value={profile.owner.postalCode} missing={missing} />
              </Group>
              <Group title="Work eligibility and timing">
                <Field label="Work authorization" name="workAuthorization" value={profile.owner.workAuthorization} missing={missing} />
                <Field label="Needs sponsorship" name="needsSponsorship" value={profile.owner.needsSponsorship} hint="Yes or No" missing={missing} />
                <Field label="Earliest start date" name="startDate" value={profile.owner.startDate} missing={missing} />
                <Field label="Notice period" name="noticePeriod" value={profile.owner.noticePeriod} hint="For example: 2 weeks, or available now" missing={missing} />
              </Group>
              <Group title="Pay">
                <Field label="Salary expectation" name="salaryExpectation" value={profile.owner.salaryExpectation} missing={missing} wide />
              </Group>
              <Group title="Education dates">
                <Field
                  label="Graduation date"
                  name="graduationDate"
                  value={edu?.graduationDate}
                  hint={edu ? `For your ${edu.degree}` : undefined}
                  missing={missing}
                  wide
                />
              </Group>
              <SaveRow note="An empty private field is cleared when you save." />
            </Card>
          </form>
        </div>
      </div>
    </div>
  );
}
