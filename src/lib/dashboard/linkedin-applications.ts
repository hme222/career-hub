import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { parseCsv } from "./linkedin";

/**
 * Your LinkedIn application history, from LinkedIn's own data export
 * ("Jobs/Job Applications.csv"). Only the date, company and job title are
 * kept: the export's contact details and screening answers are never copied.
 * The export has no replies or outcomes, so this shows effort, not results.
 */

export type LinkedInApplication = { date: string; company: string; title: string };

const FILE = path.join(process.cwd(), ".data", "linkedin-applications.json");

/** "8/16/17, 7:18 PM" or "3/30/26, 3:17 PM" to "2017-08-16". Null if it does not parse. */
export function isoFromLinkedIn(raw: string): string | null {
  const m = raw.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (!m) return null;
  const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  return `${year}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}

export function parseApplications(csv: string): LinkedInApplication[] {
  const [headers = [], ...rows] = parseCsv(csv.replace(/^﻿/, ""));
  const col = (name: string) => headers.indexOf(name);
  const [d, c, t] = [col("Application Date"), col("Company Name"), col("Job Title")];
  if (d < 0 || c < 0 || t < 0) throw new Error("This does not look like LinkedIn's Job Applications.csv.");
  return rows.flatMap((r) => {
    const date = isoFromLinkedIn(r[d] ?? "");
    return date ? [{ date, company: (r[c] ?? "").trim(), title: (r[t] ?? "").trim() }] : [];
  });
}

export type ApplicationSummary = {
  total: number;
  thisYear: number;
  last90: number;
  lastApplied: string | null;
  /** Last 12 months, oldest first, including empty months. */
  months: { month: string; count: number }[];
  byYear: { year: number; count: number }[];
};

export function summarize(apps: LinkedInApplication[], today: string): ApplicationSummary {
  const year = Number(today.slice(0, 4));
  const cutoff = new Date(Date.parse(`${today}T00:00:00Z`) - 90 * 86_400_000).toISOString().slice(0, 10);
  const months: { month: string; count: number }[] = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(year, Number(today.slice(5, 7)) - 1 - i, 1));
    const month = d.toISOString().slice(0, 7);
    months.push({ month, count: apps.filter((a) => a.date.startsWith(month)).length });
  }
  const years = new Map<number, number>();
  for (const a of apps) years.set(Number(a.date.slice(0, 4)), (years.get(Number(a.date.slice(0, 4))) ?? 0) + 1);
  return {
    total: apps.length,
    thisYear: apps.filter((a) => a.date.startsWith(String(year))).length,
    last90: apps.filter((a) => a.date >= cutoff).length,
    lastApplied: apps.map((a) => a.date).toSorted().at(-1) ?? null,
    months,
    byYear: [...years.entries()].map(([y, count]) => ({ year: y, count })).toSorted((a, b) => a.year - b.year),
  };
}

const normCompany = (c: string) => c.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * LinkedIn's export is a snapshot, and it never includes applications made on
 * company sites. This adds the jobs you marked applied in the pipeline, so the
 * monthly chart keeps up. An application that is in both (same day, same
 * company) is counted once.
 */
export function mergeApplied(
  linkedIn: LinkedInApplication[],
  pipeline: { appliedOn?: string; company: string; title: string }[],
): LinkedInApplication[] {
  const seen = new Set(linkedIn.map((a) => `${a.date}|${normCompany(a.company)}`));
  const extra = pipeline.flatMap((j) => {
    if (!j.appliedOn || !/^\d{4}-\d{2}-\d{2}$/.test(j.appliedOn)) return [];
    const key = `${j.appliedOn}|${normCompany(j.company)}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ date: j.appliedOn, company: j.company, title: j.title }];
  });
  return [...linkedIn, ...extra];
}

export async function loadApplications(): Promise<LinkedInApplication[] | null> {
  try {
    return JSON.parse(await readFile(FILE, "utf8")) as LinkedInApplication[];
  } catch {
    return null;
  }
}

/** When the application history was last imported, or null if it never was. */
export async function applicationsImportedAt(): Promise<string | null> {
  try {
    return (await stat(FILE)).mtime.toISOString();
  } catch {
    return null;
  }
}
