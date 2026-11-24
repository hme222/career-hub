"use server";

import { fitCheck, type FitResult } from "@/lib/fit/check";
import { listingCheck, type ListingResult } from "@/lib/fit/listing";
import { field, MAX_DESCRIPTION } from "@/lib/hosted/form";
import { emptyProfile } from "@/lib/hosted/profile";
import { guardPostingText } from "@/lib/security/posting-guard";
import { hostedContext } from "../deps";

/**
 * Checks pasted posting text against the signed-in friend's own profile. Nothing is saved, sent
 * or fetched: there is no link field. The fit check reads only identity-free profile parts
 * (skills and job titles); it never reads the owner-only section, which is always empty here.
 */

export type CheckState = {
  error?: string;
  title?: string;
  company?: string;
  fit?: FitResult;
  listing?: ListingResult;
  guardNotes?: string[];
} | null;

const MIN_POSTING = 200;

export async function runCheck(_prev: CheckState, formData: FormData): Promise<CheckState> {
  const { user, stores } = await hostedContext();
  const title = field(formData, "title") ?? "";
  const company = field(formData, "company") ?? "";
  const posting = field(formData, "posting", MAX_DESCRIPTION) ?? "";
  if (!title) return { error: "Add the job title." };
  if (!company) return { error: "Add the company." };
  if (posting.length < MIN_POSTING) return { error: "That is too short to judge. Paste the whole posting." };

  const guard = guardPostingText(posting);
  const profile = { ...((await stores.profile.get(user.id)) ?? emptyProfile(user.email)), owner: {} };
  return {
    title,
    company,
    fit: fitCheck({ title, company, description: guard.text }, profile),
    listing: listingCheck({ description: guard.text }),
    guardNotes: guard.flagged ? guard.findings.map((f) => `${f.kind}: ${f.excerpt}`) : undefined,
  };
}
