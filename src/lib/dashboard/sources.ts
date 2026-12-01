import type { TodayItem } from "./overview";

/**
 * Which live sources a dashboard load could not read, and what the page may honestly say because of it.
 * A failed or timed-out read must never turn into "nothing needs you" or "no matching jobs".
 */

export type Source = "gmail" | "admissions" | "pipeline" | "ranking";

export const SOURCE_LABEL: Record<Source, string> = {
  gmail: "Gmail",
  admissions: "admissions mail",
  pipeline: "your job list",
  ranking: "job scoring",
};

/** The sources the Today list is built from. Job scoring is not one of them. */
const TODAY_SOURCES: Source[] = ["gmail", "admissions", "pipeline"];

const joinWords = (words: string[]): string =>
  words.length <= 1 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;

/** "Couldn't check Gmail just now, so this list may be incomplete.", or null when nothing failed. */
export function couldNotCheck(failures: Source[]): string | null {
  const names = [...new Set(failures)].map((s) => SOURCE_LABEL[s]);
  return names.length ? `Couldn't check ${joinWords(names)} just now, so this list may be incomplete.` : null;
}

export type TodayState = { status: "items" | "clear" | "incomplete"; note: string | null };

/** "clear" only when the list is empty and every source Today depends on answered. */
export function todayState(items: TodayItem[], failures: Source[]): TodayState {
  const relevant = failures.filter((s) => TODAY_SOURCES.includes(s));
  const note = couldNotCheck(relevant);
  return { status: items.length ? "items" : note ? "incomplete" : "clear", note };
}

/** The line under the greeting. */
export function todayHeadline(count: number, state: TodayState): string {
  if (state.status === "clear") return "Nothing needs you today. Here is where things stand.";
  if (state.status === "incomplete") return "Some sources could not be checked just now, so this may not be everything.";
  const base = `${count} thing${count === 1 ? "" : "s"} need${count === 1 ? "s" : ""} you today.`;
  return state.note ? `${base} Some sources could not be checked, so there may be more.` : `${base} Everything else can wait.`;
}

export type JobsForYouState = { status: "none" | "unscored" | "ranked"; note: string | null };

/** "none" only when no jobs were found; found jobs without scores are listed, never hidden. */
export function jobsForYouState(input: { found: number; ranked: boolean; failures: Source[] }): JobsForYouState {
  if (!input.found) return { status: "none", note: null };
  if (input.ranked) return { status: "ranked", note: null };
  return { status: "unscored", note: "Scoring didn't finish this time, so these jobs are listed without scores. Reload to try again." };
}
