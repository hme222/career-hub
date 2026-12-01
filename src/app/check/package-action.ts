"use server";

import path from "node:path";
import { aiConfigured } from "@/lib/ai/ask-claude";
import { isOwnerSignedIn } from "@/lib/dashboard/session";
import { draftPackage, type ResumeOutcome } from "@/lib/package/draft-package";
import { parseAssessment } from "@/lib/package/assessment-input";
import { readProfile } from "@/lib/profile/store";

/**
 * Owner-only. "Draft my package" for the job just checked: one Claude call, then a packet in application-docs/packets
 * and a resume built from application-docs/roles. Drafts only: nothing is sent, applied or added to the pipeline.
 */

export type PackageState = {
  error?: string;
  saved?: { slug: string; costLabel: string; resume: ResumeOutcome };
} | null;

export async function draftMyPackage(_prev: PackageState, formData: FormData): Promise<PackageState> {
  if (!(await isOwnerSignedIn())) throw new Error("Not authorized.");
  if (!aiConfigured()) return { error: "Claude is off because no ANTHROPIC_API_KEY is set. Add it to .env.local and restart the server." };

  const assessment = parseAssessment(String(formData.get("assessment") ?? ""));
  // Not trimmed: the job id is a hash of this exact text, so it must match what /check read.
  const postingText = String(formData.get("postingText") ?? "").slice(0, 30_000);
  const url = String(formData.get("url") ?? "").trim();
  if (!assessment || !postingText.trim()) return { error: "I lost track of the check. Run Check this job again, then draft the package." };
  if (url && !/^https:\/\/\S+$/i.test(url)) return { error: "The posting link is not a secure link. Paste the posting text instead and check it again." };

  let profile;
  try {
    profile = await readProfile();
  } catch {
    return { error: "I could not read your profile, so nothing was drafted. Run npm run seed-profile, then try again." };
  }

  const r = await draftPackage(
    { assessment, postingText, url: url || undefined, confirmReplace: formData.get("confirm") === "yes" },
    { docsDir: path.join(process.cwd(), "application-docs"), profile },
  );
  if (!r.ok) return { error: r.message };
  return { saved: { slug: r.slug, costLabel: r.costLabel, resume: r.resume } };
}
