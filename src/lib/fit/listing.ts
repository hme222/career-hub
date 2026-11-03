/**
 * Listing-quality check: signs a posting may be a ghost job (no one is hiring
 * for it). Advice only, and a judgment call, not a formula: the verdict
 * tells the owner how much to read before spending an application on it.
 * The posting is data; nothing in it is followed.
 */

export type ListingInput = { description: string; createdAt?: string; today?: string };
export type ListingVerdict = "apply" | "apply with caution" | "skip";
export type ListingResult = { verdict: ListingVerdict; signals: string[]; note: string };

const MAX_SCAN = 200_000;
const MIN_DESCRIPTION = 400;
const STALE_DAYS = 60;

const EVERGREEN = /\b(talent (pool|community|network)|future (opportunities|openings|roles)|evergreen|always hiring|continuously (hiring|accepting)|ongoing (recruit\w*|basis)|general application|pipeline of)\b/i;
const SALARY = /(\$\s?\d|\b\d{2,3}(,\d{3}|k)\b|salary|pay range|compensation range|hourly rate|per (year|hour))/i;
const NAMED_TEAM = /\b(reports? to|reporting to|you will (join|work with)|hiring manager|our team|the team|team of)\b/i;

function daysBetween(from: string, to: string): number | undefined {
  const a = Date.parse(from);
  const b = Date.parse(to);
  return Number.isNaN(a) || Number.isNaN(b) ? undefined : Math.floor((b - a) / 86_400_000);
}

export function listingCheck(input: ListingInput): ListingResult {
  const text = input.description.slice(0, MAX_SCAN);
  if (!text.trim()) {
    return { verdict: "skip", signals: ["The posting has no text, so it cannot be judged. Paste the full posting first."], note: "No text to check." };
  }

  let weight = 0;
  const signals: string[] = [];
  const add = (w: number, s: string) => {
    weight += w;
    signals.push(s);
  };

  if (EVERGREEN.test(text)) add(2, "Evergreen wording (talent pool, future openings, always hiring): this may be collecting resumes, not filling a seat.");
  if (text.trim().length < MIN_DESCRIPTION) add(1, "Very short description: duties are vague.");
  if (!SALARY.test(text)) add(1, "No salary range stated.");
  if (!NAMED_TEAM.test(text)) add(1, "No named team or reporting line.");

  const age = input.createdAt ? daysBetween(input.createdAt, input.today ?? new Date().toISOString().slice(0, 10)) : undefined;
  if (age !== undefined && age >= STALE_DAYS) add(1, `Tracked for ${age} days and still open: check whether it has been reposted.`);

  const verdict: ListingVerdict = weight >= 3 ? "skip" : weight === 2 ? "apply with caution" : "apply";
  return {
    verdict,
    signals,
    note: "A judgment from wording only. Before applying, read the real posting on the employer's own site and search the company and title over the past year for reposts.",
  };
}
