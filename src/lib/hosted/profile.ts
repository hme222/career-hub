import { FIELD_KEYS, FIELD_TIERS, flattenProfile, type Profile } from "@/lib/profile/schema";
import { field } from "./form";

/**
 * The friend's profile: identity, education, experience and skills only. The owner-only tier
 * (address, work authorization, salary and so on) is never read from a form and is always saved
 * as {}. Pure functions, no storage.
 */

export const MAX_EXPERIENCE_ROWS = 6;
export const MAX_SKILLS = 40;
const IDENTITY_KEYS = ["firstName", "lastName", "email", "phone", "city", "linkedinUrl", "portfolioUrl"] as const;
const EXPERIENCE_PARTS = ["employer", "title", "start", "end", "location"] as const;
type Part = (typeof EXPERIENCE_PARTS)[number];

export function emptyProfile(email = ""): Profile {
  return {
    identity: { firstName: "", lastName: "", email, phone: "", city: "", linkedinUrl: "", portfolioUrl: "" },
    education: [],
    experience: [],
    skills: [],
    owner: {},
  };
}

/** Names of the standard-tier fields still empty. Names only, never values. */
export function missingProfileFields(p: Profile): string[] {
  const flat = flattenProfile({ ...p, owner: {} });
  return FIELD_KEYS.filter((k) => FIELD_TIERS[k] === "standard" && k !== "fullName" && !flat[k]);
}

export const expKey = (i: number, part: Part): string => `exp${i}${part[0].toUpperCase()}${part.slice(1)}`;

export type ProfileFormResult = { ok: true; profile: Profile } | { ok: false; message: string };

/** Applies one submitted profile form to the saved profile. Over-long values throw (naming the key); fixable input returns a message. */
export function applyProfileForm(current: Profile, fd: FormData): ProfileFormResult {
  const identity = { ...current.identity };
  for (const k of IDENTITY_KEYS) {
    const v = field(fd, k);
    if (v !== undefined) identity[k] = v;
  }
  const headline = field(fd, "headline");
  if (headline !== undefined) identity.headline = headline || undefined;

  let education = current.education.map((e) => ({ school: e.school, degree: e.degree, fieldOfStudy: e.fieldOfStudy }));
  const school = field(fd, "school");
  const degree = field(fd, "degree");
  const fieldOfStudy = field(fd, "fieldOfStudy");
  if (school !== undefined || degree !== undefined || fieldOfStudy !== undefined) {
    const [first, ...rest] = education;
    const next = {
      school: school ?? first?.school ?? "",
      degree: degree ?? first?.degree ?? "",
      fieldOfStudy: (fieldOfStudy ?? first?.fieldOfStudy) || undefined,
    };
    education = next.school || next.degree || next.fieldOfStudy ? [next, ...rest] : rest;
  }

  let experience = current.experience;
  const sawExperience = Array.from({ length: MAX_EXPERIENCE_ROWS }).some((_, i) => EXPERIENCE_PARTS.some((p) => fd.has(expKey(i, p))));
  if (sawExperience) {
    experience = [];
    for (let i = 0; i < MAX_EXPERIENCE_ROWS; i++) {
      const row = Object.fromEntries(EXPERIENCE_PARTS.map((p) => [p, field(fd, expKey(i, p)) ?? ""])) as Record<Part, string>;
      if (!EXPERIENCE_PARTS.some((p) => row[p])) continue;
      if (!row.employer || !row.title) {
        return { ok: false, message: `Experience row ${i + 1} needs both an employer and a title, or clear the whole row.` };
      }
      experience.push({ employer: row.employer, title: row.title, start: row.start, end: row.end || undefined, location: row.location || undefined });
    }
  }

  let skills = current.skills;
  const rawSkills = field(fd, "skills");
  if (rawSkills !== undefined) {
    skills = [...new Set(rawSkills.split(/[,\n]/).map((s) => s.trim()).filter(Boolean))].slice(0, MAX_SKILLS);
  }

  return { ok: true, profile: { identity, education, experience, skills, owner: {} } };
}
