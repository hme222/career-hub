import type { PipelineRecord } from "@/lib/jobs/types";
import { roleFamily, type Listing } from "./parse";

/**
 * Jobs you saved (not applied to) as listings, so they are read and rated the
 * same way as jobs from your newsletters and alerts, and can appear in Top
 * picks. Only the three target roles are rated; a saved job of another kind
 * stays in your list unrated.
 */
export function savedListings(records: PipelineRecord[]): Listing[] {
  return records
    .filter((j) => j.stage === "saved" || j.stage === "fit-checked")
    .flatMap((j): Listing[] => {
      const family = roleFamily(j.title);
      if (!family) return [];
      return [{ title: j.title, company: j.company === "Company not listed" ? "" : j.company, location: "", url: j.postingUrl, source: "Saved", emailDate: j.createdAt, family, employment: "full-time" }];
    });
}

/** LinkedIn job pages need a sign-in, so they cannot be read here; paste the posting into Check a job to rate it. */
export const needsSignIn = (url: string): boolean => /^https:\/\/([a-z]+\.)?linkedin\.com\//i.test(url);
