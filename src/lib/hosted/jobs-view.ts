import { daysUntilFollowUp, isStale } from "@/lib/jobs/constants";
import { PIPELINE_STAGES, type PipelineRecord, type PipelineStage } from "@/lib/jobs/types";

/** What the jobs list shows and how the URL filters work. Pure functions, no storage. */

export const STAGE_FILTERS = ["active", "closed", "all"] as const;
export type StageFilter = (typeof STAGE_FILTERS)[number];
export type Source = PipelineRecord["source"];
export const SOURCES: readonly Source[] = ["manual", "email", "alert", "site"];
export type JobFilters = { stage: StageFilter; source: Source | "all" };

export const STAGE_LABELS: Record<PipelineStage, string> = {
  saved: "Saved",
  "fit-checked": "Fit checked",
  applied: "Applied",
  replied: "Replied",
  interview: "Interview",
  offer: "Offer",
  closed: "Closed",
};
export const STAGE_FILTER_LABELS: Record<StageFilter, string> = { active: "Active", closed: "Closed", all: "All" };
export const SOURCE_LABELS: Record<Source, string> = { manual: "Pasted by me", email: "From email", alert: "From an alert", site: "From a site" };

export const CLOSED_REASONS = { rejected: "Rejected", withdrawn: "I withdrew", filled: "Position filled", expired: "Posting expired", other: "Other" } as const;
export type ClosedReason = keyof typeof CLOSED_REASONS;
const CLOSED_PREFIX = "Closed reason: ";

/** The closed reason lives in the record's notes column as one line; these two convert both ways. */
export const closedReasonNote = (r: ClosedReason): string => `${CLOSED_PREFIX}${CLOSED_REASONS[r]}`;
export function closedReasonOf(notes: string | undefined): ClosedReason | undefined {
  if (!notes?.startsWith(CLOSED_PREFIX)) return undefined;
  const label = notes.slice(CLOSED_PREFIX.length).trim();
  return (Object.keys(CLOSED_REASONS) as ClosedReason[]).find((k) => CLOSED_REASONS[k] === label);
}

type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

/** Reads ?stage= and ?source=. Anything unrecognised falls back to the default view (active, any source). */
export function parseFilters(sp: Params): JobFilters {
  const stage = first(sp.stage);
  const source = first(sp.source);
  return {
    stage: (STAGE_FILTERS as readonly string[]).includes(stage ?? "") ? (stage as StageFilter) : "active",
    source: (SOURCES as readonly string[]).includes(source ?? "") ? (source as Source) : "all",
  };
}

export type JobSort = "default" | "best-fit";

/** Reads ?sort=. Only "best-fit" changes the view; anything else is the default list. */
export function parseSort(sp: Params): JobSort {
  return first(sp.sort) === "best-fit" ? "best-fit" : "default";
}

export function filterJobs(rows: PipelineRecord[], f: JobFilters): PipelineRecord[] {
  return rows.filter(
    (r) => (f.stage === "all" || (f.stage === "closed") === (r.stage === "closed")) && (f.source === "all" || r.source === f.source),
  );
}

export type JobFlags = { followUp: string | null; stale: boolean };

/** Badge text for one record. Closed records carry no badges. */
export function jobFlags(item: PipelineRecord, today: string): JobFlags {
  if (item.stage === "closed") return { followUp: null, stale: false };
  const d = daysUntilFollowUp(item, today);
  const followUp = d === null || d > 0 ? null : d === 0 ? "Follow-up due today" : `Follow-up overdue by ${-d} day${d === -1 ? "" : "s"}`;
  return { followUp, stale: isStale(item, today) };
}

/** Records that need attention first, then the most recently changed. */
export function sortJobs(rows: PipelineRecord[], today: string): PipelineRecord[] {
  const rank = (r: PipelineRecord) => {
    const f = jobFlags(r, today);
    return f.followUp ? 0 : f.stale ? 1 : 2;
  };
  return rows.toSorted((a, b) => rank(a) - rank(b) || b.updatedAt.localeCompare(a.updatedAt) || b.id - a.id);
}

export const isStage = (v: string | undefined): v is PipelineStage => !!v && (PIPELINE_STAGES as string[]).includes(v);
