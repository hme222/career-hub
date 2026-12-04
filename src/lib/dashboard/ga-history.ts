import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { GaReport } from "./ga-report";

/**
 * Every Google Analytics report the hub has read, kept on this Mac so the
 * figures outlast the emails. Gmail only gives back the last 180 days, and a
 * deleted email is gone; this file is the long record. It holds the figures
 * exactly as each email stated them, one entry per email, and is never edited
 * after it is saved: a report already on file wins over a later re-read.
 */

const FILE = path.join(process.cwd(), ".data", "ga-reports.json");
const MAX_SAVED = 300;

const isReport = (r: unknown): r is GaReport => {
  const o = r as Partial<GaReport> | null;
  return Boolean(o) && typeof o?.id === "string" && typeof o?.date === "string" && !Number.isNaN(Date.parse(o.date)) && typeof o?.metrics === "object" && Array.isArray(o?.pages);
};

/** Saved reports plus any new ones, one per email, newest first. */
export function mergeGaReports(saved: GaReport[], fresh: GaReport[]): GaReport[] {
  const byId = new Map<string, GaReport>();
  for (const r of [...fresh, ...saved]) if (isReport(r)) byId.set(r.id, r); // saved comes last, so it wins
  return [...byId.values()].toSorted((a, b) => b.date.localeCompare(a.date)).slice(0, MAX_SAVED);
}

export async function readGaHistory(): Promise<GaReport[]> {
  try {
    const parsed: unknown = JSON.parse(await readFile(FILE, "utf8"));
    return Array.isArray(parsed) ? parsed.filter(isReport) : [];
  } catch {
    return [];
  }
}

/** Adds newly read reports to the file and returns the whole record. A file that cannot be written only means nothing was added this time. */
export async function saveGaReports(fresh: GaReport[]): Promise<GaReport[]> {
  const saved = await readGaHistory();
  const merged = mergeGaReports(saved, fresh);
  if (merged.length !== saved.length) {
    try {
      await mkdir(path.dirname(FILE), { recursive: true });
      await writeFile(FILE, JSON.stringify(merged), { mode: 0o600 });
      await chmod(FILE, 0o600);
    } catch {
      // read-only disk or similar: today's reports still show, they are just not kept
    }
  }
  return merged;
}
