import { isoFromLinkedIn } from "./linkedin-applications";
import { parseCsv } from "./linkedin";

/**
 * Jobs you saved on LinkedIn, from LinkedIn's own data export
 * ("Jobs/Saved Jobs.csv"). Only the save date, link, title and company are
 * kept. The posting itself is not read: LinkedIn pages need a sign-in.
 */

export type SavedJob = { savedOn: string; url: string; title: string; company: string };

export function parseSavedJobs(csv: string): SavedJob[] {
  const [headers = [], ...rows] = parseCsv(csv.replace(/^﻿/, ""));
  const col = (name: string) => headers.indexOf(name);
  const [d, u, t, c] = [col("Saved Date"), col("Job Url"), col("Job Title"), col("Company Name")];
  if (d < 0 || u < 0 || t < 0 || c < 0) throw new Error("This does not look like LinkedIn's Saved Jobs.csv.");
  return rows.flatMap((r) => {
    const savedOn = isoFromLinkedIn(r[d] ?? "");
    const url = (r[u] ?? "").trim().replace(/^http:\/\//i, "https://");
    const title = (r[t] ?? "").trim();
    return savedOn && /^https:\/\//.test(url) && title ? [{ savedOn, url, title, company: (r[c] ?? "").trim() || "Company not listed" }] : [];
  });
}
