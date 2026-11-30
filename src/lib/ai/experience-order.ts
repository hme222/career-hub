/** Shared ordering for profile roles sent to the model (cover letters and mock interviews). */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * A sortable number for a free-text start date ("2021", "2021-03", "03/2021", "Mar 2021", "March 2021"):
 * year * 100 + month, with month 0 when only the year is readable. -1 when no year is readable.
 */
function startKey(start: string): number {
  const s = start.toLowerCase();
  const year = s.match(/\b(19|20)\d{2}\b/);
  if (!year) return -1;
  const y = Number(year[0]);
  const iso = s.match(/\b\d{4}-(\d{1,2})\b/);
  const slash = s.match(/\b(\d{1,2})\/\d{4}\b/);
  const named = MONTHS.findIndex((m) => new RegExp(`\\b${m}`).test(s));
  const m = iso ? Number(iso[1]) : slash ? Number(slash[1]) : named >= 0 ? named + 1 : 0;
  return y * 100 + (m >= 1 && m <= 12 ? m : 0);
}

/**
 * The profile keeps roles in the order the friend typed them, so the most recent are not guaranteed first.
 * Newest start first; roles whose start cannot be read go last; ties keep typed order (toSorted is stable).
 */
export function newestFirst<T extends { start?: string }>(rows: T[]): T[] {
  return rows.toSorted((a, b) => startKey(b.start ?? "") - startKey(a.start ?? ""));
}
