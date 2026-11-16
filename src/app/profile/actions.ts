"use server";

import { revalidatePath } from "next/cache";
import { isOwnerSignedIn } from "@/lib/dashboard/session";
import { type Profile } from "@/lib/profile/schema";
import { readProfile, writeProfile } from "@/lib/profile/store";

/**
 * Server Actions are reachable by direct POST, so each one checks the owner
 * session itself. Each action reads only its own allow-listed form keys;
 * anything else posted is ignored (no mass assignment across tiers).
 */

const MAX_VALUE = 500;
const IDENTITY_KEYS = ["firstName", "lastName", "email", "phone", "city", "linkedinUrl", "portfolioUrl"] as const;
const OWNER_KEYS = ["streetAddress", "postalCode", "workAuthorization", "needsSponsorship", "salaryExpectation", "startDate", "noticePeriod"] as const;

async function requireOwner(): Promise<void> {
  if (!(await isOwnerSignedIn())) throw new Error("Not authorized.");
}

/** Trimmed value if the form carried the key, otherwise undefined. Messages name the key, never the value. */
function field(fd: FormData, key: string): string | undefined {
  if (!fd.has(key)) return undefined;
  const v = String(fd.get(key) ?? "").trim();
  if (v.length > MAX_VALUE) throw new Error(`Value for ${key} is too long.`);
  return v;
}

function withEducation(p: Profile, patch: { fieldOfStudy?: string; graduationDate?: string }): Profile["education"] {
  if (!p.education.length || (patch.fieldOfStudy === undefined && patch.graduationDate === undefined)) return p.education;
  const [first, ...rest] = p.education;
  const next = { ...first };
  if (patch.fieldOfStudy !== undefined) next.fieldOfStudy = patch.fieldOfStudy || undefined;
  if (patch.graduationDate !== undefined) next.graduationDate = patch.graduationDate || undefined;
  return [next, ...rest];
}

export async function saveStandardFields(formData: FormData): Promise<void> {
  await requireOwner();
  const p = await readProfile();
  const identity = { ...p.identity };
  for (const k of IDENTITY_KEYS) {
    const v = field(formData, k);
    if (v) identity[k] = v; // required fields: blank means "leave as is"
  }
  const headline = field(formData, "headline");
  if (headline !== undefined) identity.headline = headline || undefined;
  const education = withEducation(p, { fieldOfStudy: field(formData, "fieldOfStudy") });
  await writeProfile({ ...p, identity, education });
  revalidatePath("/profile");
}

export async function saveOwnerFields(formData: FormData): Promise<void> {
  await requireOwner();
  const p = await readProfile();
  const owner = { ...p.owner };
  for (const k of OWNER_KEYS) {
    const v = field(formData, k);
    if (v === undefined) continue;
    if (v) owner[k] = v;
    else delete owner[k];
  }
  const education = withEducation(p, { graduationDate: field(formData, "graduationDate") });
  await writeProfile({ ...p, owner, education });
  revalidatePath("/profile");
}

/** One form for the whole page: saves the standard and the private fields together so nothing typed is lost. */
export async function saveProfile(formData: FormData): Promise<void> {
  await requireOwner();
  await saveStandardFields(formData);
  await saveOwnerFields(formData);
}
