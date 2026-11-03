import { z } from "zod";

/**
 * Tiers (see the design spec): "standard" may appear in chat; "private" is
 * stored locally and filled only on a verified page. Self-identification
 * answers and government/financial identifiers are never stored.
 */
export type Tier = "standard" | "private";

export const FIELD_TIERS = {
  firstName: "standard",
  lastName: "standard",
  fullName: "standard",
  email: "standard",
  phone: "standard",
  city: "standard",
  linkedinUrl: "standard",
  portfolioUrl: "standard",
  school: "standard",
  degree: "standard",
  fieldOfStudy: "standard",
  currentTitle: "standard",
  currentEmployer: "standard",
  streetAddress: "private",
  postalCode: "private",
  graduationDate: "private",
  workAuthorization: "private",
  needsSponsorship: "private",
  salaryExpectation: "private",
  startDate: "private",
  noticePeriod: "private",
} as const satisfies Record<string, Tier>;

export type FieldKey = keyof typeof FIELD_TIERS;
export const FIELD_KEYS = Object.keys(FIELD_TIERS) as FieldKey[];

const text = z.string();

export const ProfileSchema = z.object({
  identity: z.object({
    firstName: text,
    lastName: text,
    email: text,
    phone: text,
    city: text,
    linkedinUrl: text,
    portfolioUrl: text,
    headline: text.optional(),
  }),
  education: z.array(
    z.object({
      school: text,
      degree: text,
      fieldOfStudy: text.optional(),
      graduationDate: text.optional(),
    }),
  ),
  experience: z.array(
    z.object({
      employer: text,
      title: text,
      start: text,
      end: text.optional(),
      location: text.optional(),
    }),
  ),
  skills: z.array(text).optional(),
  owner: z.object({
    streetAddress: text.optional(),
    postalCode: text.optional(),
    workAuthorization: text.optional(),
    needsSponsorship: text.optional(),
    salaryExpectation: text.optional(),
    startDate: text.optional(),
    noticePeriod: text.optional(),
  }),
});

export type Profile = z.infer<typeof ProfileSchema>;

/** One value per canonical key. Highest degree = first education entry; current job = first open-ended role. */
export function flattenProfile(p: Profile): Partial<Record<FieldKey, string>> {
  const edu = p.education[0];
  const job = p.experience.find((e) => !e.end) ?? p.experience[0];
  const flat: Partial<Record<FieldKey, string>> = {
    firstName: p.identity.firstName,
    lastName: p.identity.lastName,
    fullName: `${p.identity.firstName} ${p.identity.lastName}`.trim(),
    email: p.identity.email,
    phone: p.identity.phone,
    city: p.identity.city,
    linkedinUrl: p.identity.linkedinUrl,
    portfolioUrl: p.identity.portfolioUrl,
    school: edu?.school,
    degree: edu?.degree,
    fieldOfStudy: edu?.fieldOfStudy,
    graduationDate: edu?.graduationDate,
    currentTitle: job?.title,
    currentEmployer: job?.employer,
    ...p.owner,
  };
  for (const k of FIELD_KEYS) if (!flat[k]?.trim()) delete flat[k];
  return flat;
}
