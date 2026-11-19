import { SectionHeading } from "@/components/section-heading";
import type { Profile } from "@/lib/profile/schema";
import { FIELD_KEYS, type FieldKey } from "@/lib/profile/schema";
import { SideMenu, WithSideMenu, type SideMenuItem } from "@/components/side-menu";
import { AskDock } from "../dashboard/ask-dock";
import { Stamp } from "../dashboard/visuals";
import { saveProfile } from "./actions";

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


type Tone = "mint" | "sky" | "lilac" | "peach" | "pink";
const TONE: Record<Tone, string> = { mint: "var(--mint)", sky: "var(--sky)", lilac: "var(--lilac)", peach: "#ffc7a8", pink: "var(--pink)" };
const tint = (t: Tone, pct: number) => `color-mix(in oklab, ${TONE[t]} ${pct}%, transparent)`;

type FieldDef = { label: string; name: string; hint?: string; value: string | undefined };
type SectionDef = { id: string; emoji: string; title: string; tone: Tone; private: boolean; why: string; fields: FieldDef[] };

function sections(profile: Profile): SectionDef[] {
  const id = profile.identity;
  const edu = profile.education[0];
  const o = profile.owner;
  return [
    {
      id: "who", emoji: "👋", title: "Who you are", tone: "pink", private: false,
      why: "Your name and headline lead every application.",
      fields: [
        { label: "First name", name: "firstName", value: id.firstName },
        { label: "Last name", name: "lastName", value: id.lastName },
        { label: "Headline", name: "headline", value: id.headline, hint: "The role you want, in one line." },
      ],
    },
    {
      id: "reach", emoji: "📬", title: "How to reach you", tone: "sky", private: false,
      why: "The first thing a recruiter looks for.",
      fields: [
        { label: "Email", name: "email", value: id.email },
        { label: "Phone", name: "phone", value: id.phone },
        { label: "City", name: "city", value: id.city },
      ],
    },
    {
      id: "online", emoji: "🌐", title: "Find you online", tone: "lilac", private: false,
      why: "These links go on forms and resumes.",
      fields: [
        { label: "LinkedIn", name: "linkedinUrl", value: id.linkedinUrl, hint: "Start with https://" },
        { label: "Portfolio", name: "portfolioUrl", value: id.portfolioUrl, hint: "Start with https://" },
      ],
    },
    {
      id: "school", emoji: "🎓", title: "School", tone: "peach", private: false,
      why: "Answers the education questions on forms.",
      fields: [
        { label: "Field of study", name: "fieldOfStudy", value: edu?.fieldOfStudy, hint: edu ? `For your ${edu.degree}, ${edu.school}` : undefined },
      ],
    },
    {
      id: "home", emoji: "🏠", title: "Home", tone: "mint", private: true,
      why: "Fills address fields. Stays on this Mac.",
      fields: [
        { label: "Street address", name: "streetAddress", value: o.streetAddress },
        { label: "Postal code", name: "postalCode", value: o.postalCode },
      ],
    },
    {
      id: "work", emoji: "🧳", title: "Work eligibility and timing", tone: "sky", private: true,
      why: "Answers the yes/no questions on almost every form. Stays on this Mac.",
      fields: [
        { label: "Work authorization", name: "workAuthorization", value: o.workAuthorization },
        { label: "Needs sponsorship", name: "needsSponsorship", value: o.needsSponsorship, hint: "Yes or No" },
        { label: "Earliest start date", name: "startDate", value: o.startDate },
        { label: "Notice period", name: "noticePeriod", value: o.noticePeriod, hint: "For example: 2 weeks, or available now" },
      ],
    },
    {
      id: "pay", emoji: "💸", title: "Pay", tone: "pink", private: true,
      why: "A number you decide once, not on every form. Stays on this Mac.",
      fields: [{ label: "Salary expectation", name: "salaryExpectation", value: o.salaryExpectation }],
    },
    {
      id: "grad", emoji: "📅", title: "Graduation", tone: "lilac", private: true,
      why: "Education sections ask for it. Stays on this Mac.",
      fields: [{ label: "Graduation date", name: "graduationDate", value: edu?.graduationDate, hint: edu ? `For your ${edu.degree}` : undefined }],
    },
  ];
}

function Input({ f, tag }: { f: FieldDef; tag?: { emoji: string; title: string; tone: Tone; private: boolean } }) {
  return (
    <div>
      <label htmlFor={`f-${f.name}`} className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium">
        <span>{f.label}</span>
        {tag ? (
          <span className="badge" style={{ background: tint(tag.tone, 45) }}>
            <span aria-hidden className="mr-1">{tag.emoji}</span>
            {tag.title}
            {tag.private ? " · stays on this Mac" : ""}
          </span>
        ) : null}
      </label>
      <input
        id={`f-${f.name}`}
        name={f.name}
        defaultValue={f.value ?? ""}
        autoComplete="off"
        maxLength={500}
        aria-describedby={f.hint ? `h-${f.name}` : undefined}
        className="field mt-1.5"
      />
      {f.hint ? (
        <p id={`h-${f.name}`} className="mt-1 text-xs text-[var(--muted)]">
          {f.hint}
        </p>
      ) : null}
    </div>
  );
}

function levelLine(pct: number): { emoji: string; text: string } {
  if (pct >= 100) return { emoji: "🎉", text: "Fully loaded. Forms can fill themselves." };
  if (pct >= 70) return { emoji: "🔥", text: "So close. Finish the last few." };
  if (pct >= 40) return { emoji: "🚀", text: "Getting there. Each one saves typing later." };
  return { emoji: "🌱", text: "Just getting started." };
}

export function ProfileUI({ profile, missingKeys, savedAt = null }: { profile: Profile; missingKeys: FieldKey[]; savedAt?: string | null }) {
  const id = profile.identity;
  const missing = new Set(missingKeys.map((k) => FIELD_FOR_KEY[k]).filter((n): n is string => Boolean(n)));
  const total = FIELD_KEYS.length;
  const filled = total - missingKeys.length;
  const pct = Math.round((filled / total) * 100);
  const initials = `${id.firstName?.[0] ?? ""}${id.lastName?.[0] ?? ""}`.toUpperCase();
  const level = levelLine(pct);
  const all = sections(profile);
  const todo = all.flatMap((sec) => sec.fields.filter((f) => missing.has(f.name)).map((f) => ({ f, sec })));
  const saved = all
    .map((sec) => ({ sec, fields: sec.fields.filter((f) => !missing.has(f.name)) }))
    .filter((x) => x.fields.length);
  const minutes = Math.max(1, Math.ceil(todo.length / 4));
  const menu: SideMenuItem[] = [
    { target: "overview", label: "Overview", emoji: "🏠" },
    ...(todo.length ? [{ target: "todo", label: "Add these", emoji: "✨", count: todo.length }] : []),
    ...saved.map(({ sec }) => ({ target: `sec-${sec.id}`, label: sec.title, emoji: sec.emoji })),
    { target: "never-stored", label: "Never stored", emoji: "🔒" },
  ];

  return (
    <WithSideMenu menu={<SideMenu title="On this page" items={menu} />} wide="max-w-5xl">
     <div className="max-w-2xl">
      <div id="overview" className="scroll-mt-28">
      <SectionHeading eyebrow="Private · stays on this Mac" title="Your profile" as="h1" />
      <p className="mt-4 text-[var(--muted)]">Fill this in once, and application forms can be filled in seconds.</p>

      <section
        aria-label="Profile summary"
        className="glass mt-8 flex flex-wrap items-center gap-5 rounded-[2rem] p-5 sm:p-6"
        style={{ backgroundImage: "linear-gradient(135deg, color-mix(in oklab, var(--pink) 26%, transparent), color-mix(in oklab, var(--sky) 22%, transparent) 60%, color-mix(in oklab, var(--mint) 22%, transparent))" }}
      >
        <div
          role="progressbar"
          aria-label="Profile completeness"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          className="grid size-20 shrink-0 place-items-center rounded-full"
          style={{ background: `conic-gradient(var(--accent) ${pct}%, color-mix(in oklab, var(--foreground) 12%, transparent) 0)` }}
        >
          <span aria-hidden className="grid size-[3.9rem] place-items-center rounded-full font-display text-xl font-semibold text-[#2a1f3d]" style={{ background: "var(--iri)" }}>
            {initials || "·"}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-display text-2xl font-medium leading-tight">
            {id.firstName} {id.lastName}
          </p>
          <p className="text-sm text-[var(--muted)]">{id.headline || "Add a headline"}</p>
          <p className="mt-2 font-medium">
            <span aria-hidden className="mr-1">{level.emoji}</span>
            {pct}% complete <span className="font-normal text-[var(--muted)]">· {filled} of {total}</span>
          </p>
          <p className="text-sm text-[var(--muted)]">{level.text}</p>
          <Stamp items={[["Last saved", savedAt]]} />
        </div>
      </section>
      </div>

      <form action={saveProfile} className="mt-12">
        {todo.length ? (
          <section id="todo" aria-labelledby="todo-h" className="scroll-mt-28">
            <h2 id="todo-h" className="font-display text-2xl font-medium">
              <span aria-hidden className="mr-2">✨</span>Add these {todo.length}
            </h2>
            <p className="mt-1 text-sm text-[var(--muted)]">About {minutes} minute{minutes === 1 ? "" : "s"}. Each one saves you typing on every application.</p>
            <div className="glass mt-6 grid gap-6 rounded-3xl p-6 sm:p-8">
              {todo.map(({ f, sec }) => (
                <Input key={f.name} f={f} tag={sec} />
              ))}
            </div>
          </section>
        ) : (
          <p className="rounded-2xl p-5 text-center font-medium" style={{ background: tint("mint", 40) }}>
            🎉 Nothing left to add. You are all set.
          </p>
        )}

        <section aria-labelledby="saved-h" className="mt-14">
          <h2 id="saved-h" className="font-display text-2xl font-medium">
            <span aria-hidden className="mr-2">✅</span>Already saved
          </h2>
          <p className="mt-1 text-sm text-[var(--muted)]">Open a section to change it.</p>
          <div className="mt-6 grid gap-3">
            {saved.map(({ sec, fields }) => (
              <details
                key={sec.id}
                id={`sec-${sec.id}`}
                className="group scroll-mt-28 rounded-3xl p-1"
                style={{ background: tint(sec.tone, 20), border: `1px solid ${tint(sec.tone, 50)}` }}
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-3xl px-5 py-4">
                  <span className="flex items-center gap-3">
                    <span aria-hidden className="text-xl">{sec.emoji}</span>
                    <span>
                      <span className="block font-medium">{sec.title}</span>
                      <span className="block text-xs text-[var(--muted)]">{sec.why}</span>
                    </span>
                  </span>
                  <span aria-hidden className="text-[var(--muted)] transition group-open:rotate-180">▾</span>
                </summary>
                <div className="grid gap-4 px-5 pb-5 pt-1">
                  {fields.map((f) => (
                    <Input key={f.name} f={f} />
                  ))}
                </div>
              </details>
            ))}
          </div>
        </section>

        <div className="glass sticky bottom-4 z-10 mt-10 flex flex-wrap items-center justify-between gap-3 rounded-full px-5 py-3 shadow-lg">
          <p className="text-sm text-[var(--muted)]">Saves everything on this page.</p>
          <button className="btn btn-primary">Save changes ✨</button>
        </div>
      </form>

      <p className="mt-6 text-xs text-[var(--muted)]">A blank required field keeps its current value. A blank private field is cleared.</p>

      <p id="never-stored" className="mt-8 scroll-mt-28 rounded-2xl bg-[var(--glass)] p-4 text-sm text-[var(--muted)]">
        <span aria-hidden className="mr-1">🔒</span>
        Never stored here: veteran, gender, race, disability, and similar answers. You answer those on each application.
      </p>
     </div>
      <AskDock />
    </WithSideMenu>
  );
}
