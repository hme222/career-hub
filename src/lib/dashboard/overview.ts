import type { PipelineRecord } from "@/lib/jobs/types";
import { isLegacyAutoFollowUp, isStale, REPLIED_STAGES } from "@/lib/jobs/constants";
import { ADMISSIONS_NUDGE_DAYS } from "./admissions-rules";

/**
 * The numbers behind the top of the dashboard. Pure functions, so every figure
 * can be traced to a rule and tested. Definitions are shown beside each number.
 */

const DAY = 86_400_000;
const ms = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
export const daysBetween = (from: string, to: string) => Math.round((ms(to) - ms(from)) / DAY);
const addDays = (iso: string, n: number) => new Date(ms(iso) + n * DAY).toISOString().slice(0, 10);

export type Funnel = {
  /** Applications you sent: has an applied date, or is past the applied stage. */
  sent: number;
  /** Sent in the last 30 days. */
  sentLast30: number;
  /** Sent and answered by a person at any point: in replied, interview or offer now, or closed with a reply date on record. Rejections alone are not counted. */
  replied: number;
  interviews: number;
  offers: number;
  /** Open applications with no answer yet. */
  waiting: number;
  closed: number;
  saved: number;
  /** replied / sent, or null when fewer than 10 were sent (too few for a rate). */
  replyRate: number | null;
  /** Applications sent per week, the last 8 weeks, oldest first. */
  weekly: { weekStart: string; count: number }[];
};

export function funnel(all: PipelineRecord[], today: string): Funnel {
  const past = ["applied", "replied", "interview", "offer"];
  const sentRecs = all.filter((j) => j.appliedOn || past.includes(j.stage));
  // Ever answered: in a replied stage now, or a reply date was recorded before the job was closed.
  const replied = sentRecs.filter((j) => REPLIED_STAGES.includes(j.stage) || Boolean(j.repliedOn)).length;
  const weekly: Funnel["weekly"] = [];
  for (let w = 7; w >= 0; w--) {
    const start = addDays(today, -7 * w - 6);
    const end = addDays(today, -7 * w);
    weekly.push({ weekStart: start, count: sentRecs.filter((j) => j.appliedOn && j.appliedOn >= start && j.appliedOn <= end).length });
  }
  return {
    sent: sentRecs.length,
    sentLast30: sentRecs.filter((j) => j.appliedOn && daysBetween(j.appliedOn, today) <= 30 && daysBetween(j.appliedOn, today) >= 0).length,
    replied,
    interviews: all.filter((j) => j.stage === "interview").length,
    offers: all.filter((j) => j.stage === "offer").length,
    waiting: all.filter((j) => j.stage === "applied").length,
    closed: all.filter((j) => j.stage === "closed").length,
    saved: all.filter((j) => j.stage === "saved" || j.stage === "fit-checked").length,
    replyRate: sentRecs.length >= 10 ? replied / sentRecs.length : null,
    weekly,
  };
}

/** True when the application was sent: it has an applied date, or is past the applied stage. Same rule as the funnel. */
export function wasSent(j: Pick<PipelineRecord, "stage" | "appliedOn">): boolean {
  return Boolean(j.appliedOn) || ["applied", "replied", "interview", "offer"].includes(j.stage);
}

/** Closed applications that were sent and have no reply date on record. These are the ones the reply rate cannot see. */
export function closedMissingReply(all: PipelineRecord[]): PipelineRecord[] {
  return all.filter((j) => j.stage === "closed" && wasSent(j) && !j.repliedOn);
}

/** The words beside the weekly pace chart: this week, the 8-week average and the best week. */
export function paceSummary(weekly: Funnel["weekly"]): { thisWeek: number; average: number; best: number } {
  const counts = weekly.map((w) => w.count);
  const total = counts.reduce((a, b) => a + b, 0);
  return {
    thisWeek: counts.at(-1) ?? 0,
    average: counts.length ? Math.round((total / counts.length) * 10) / 10 : 0,
    best: Math.max(0, ...counts),
  };
}

export type KeyDate = {
  date: string;
  /** Whole days from today; negative once it has passed. */
  daysLeft: number;
  label: string;
  kind: "deadline" | "custom" | "nudge";
  programId: string;
  school: string;
  program: string;
};

type P = { id: string; school: string; program: string; deadline: string; dates: { date: string; label: string }[]; stage: string };
type T = { status: string; lastDate: string; sentCount: number };

/** Every date worth acting on, for the programs you track, soonest first. `threadsFor` returns the admissions email threads that belong to a program. */
export function keyDates(programs: P[], threadsFor: (p: P) => T[], today: string): KeyDate[] {
  const out: KeyDate[] = [];
  for (const p of programs) {
    const base = { programId: p.id, school: p.school, program: p.program };
    const add = (date: string, label: string, kind: KeyDate["kind"]) => out.push({ ...base, date, label, kind, daysLeft: daysBetween(today, date) });
    if (p.deadline) add(p.deadline, "Application deadline", "deadline");
    for (const d of p.dates) add(d.date, d.label, "custom");
    const waiting = threadsFor(p).filter((t) => t.status === "waiting" && t.sentCount > 0);
    const newest = waiting.toSorted((a, b) => b.lastDate.localeCompare(a.lastDate))[0];
    if (newest) add(addDays(newest.lastDate, ADMISSIONS_NUDGE_DAYS), "Nudge them if no answer", "nudge");
  }
  return out.toSorted((a, b) => a.date.localeCompare(b.date) || a.school.localeCompare(b.school));
}

export type TodayItem = { emoji: string; text: string; href: string; urgent: boolean };

export type FollowUp = { id: number; title: string; company: string; nextFollowUp: string };

/** Up to this many follow-ups get their own line on Today; more are folded into one. */
export const FOLLOW_UPS_LISTED_SEPARATELY = 3;

/** A follow-up date more than this many days past is old: it still shows, but as one calm line instead of an urgent one. */
export const FOLLOW_UP_RECENT_DAYS = 14;

const FOLLOW_UP_STAGES: PipelineRecord["stage"][] = ["applied", "replied", "interview", "offer"];

/**
 * Job follow-ups due today or earlier, most overdue first. Same rule as the pipeline's dueFollowUps (a
 * follow-up date on or before today), limited to open applications: applied, replied, interview or offer.
 * Applications that have gone quiet (60+ days, no change) are left out, because Today's quiet item
 * already asks about them. A date an older version set on its own (10 days after Applied, no contact) is left
 * out too: most applications have no email or person to follow up with, so it was never a task.
 */
export function followUpsDue(all: PipelineRecord[], today: string): FollowUp[] {
  return all
    .filter((j): j is PipelineRecord & { nextFollowUp: string } => Boolean(j.nextFollowUp) && j.nextFollowUp! <= today && FOLLOW_UP_STAGES.includes(j.stage) && !isStale(j, today) && !isLegacyAutoFollowUp(j))
    .toSorted((a, b) => a.nextFollowUp.localeCompare(b.nextFollowUp) || a.id - b.id)
    .map((j) => ({ id: j.id, title: j.title, company: j.company, nextFollowUp: j.nextFollowUp }));
}

/**
 * What needs you today, most urgent first. Empty means nothing does (only when every source was read).
 * An overdue follow-up is urgent; one due today is not, since today is still on time.
 */
export function todayQueue(input: {
  answers: number;
  programsWaitingOnYou: string[];
  keyDates: KeyDate[];
  /** Open applications you sent that have gone 60 days with no change. */
  quiet: number;
  /** From followUpsDue. */
  followUps: FollowUp[];
  /** Application packets ready to review. */
  packetsReady: number;
  today: string;
}): TodayItem[] {
  const items: TodayItem[] = [];
  if (input.answers) items.push({ emoji: "💌", text: `${input.answers} job email${input.answers === 1 ? " looks" : "s look"} like an interview or an offer. Check ${input.answers === 1 ? "it" : "them"} first.`, href: "#needs-answer", urgent: true });
  for (const s of input.programsWaitingOnYou) items.push({ emoji: "🎓", text: `${s} is waiting on you (documents, an interview or a decision).`, href: "#programs", urgent: true });
  for (const k of input.keyDates) {
    if (k.daysLeft > 14 || k.daysLeft < -3) continue;
    const when = k.daysLeft < 0 ? `${-k.daysLeft} days ago` : k.daysLeft === 0 ? "today" : k.daysLeft === 1 ? "tomorrow" : `in ${k.daysLeft} days`;
    items.push({ emoji: k.kind === "nudge" ? "✉️" : "🗓️", text: `${k.school}: ${k.label.toLowerCase()} ${when} (${k.date}).`, href: "#key-dates", urgent: k.daysLeft <= 3 && k.kind !== "nudge" });
  }
  // A follow-up date is a nudge, not a debt. Recent ones are worth acting on; a pile of old ones is shown as one calm line.
  const lateBy = (f: FollowUp) => daysBetween(f.nextFollowUp, input.today);
  const recent = input.followUps.filter((f) => lateBy(f) <= FOLLOW_UP_RECENT_DAYS);
  const older = input.followUps.length - recent.length;
  if (recent.length > FOLLOW_UPS_LISTED_SEPARATELY) {
    const oldest = recent[0];
    const late = lateBy(oldest);
    items.push({
      emoji: "📨",
      text: late > 0 ? `${recent.length} follow-ups are due. The oldest is ${oldest.company}, ${late} day${late === 1 ? "" : "s"} overdue.` : `${recent.length} follow-ups are due today.`,
      href: "#job-search",
      urgent: late > 0,
    });
  } else {
    for (const f of recent) {
      const late = lateBy(f);
      items.push({
        emoji: "📨",
        text: late > 0 ? `Follow up with ${f.company} about ${f.title}: it was due ${late} day${late === 1 ? "" : "s"} ago (${f.nextFollowUp}).` : `Follow up with ${f.company} about ${f.title} today.`,
        href: `#job-${f.id}`,
        urgent: late > 0,
      });
    }
  }
  if (older) items.push({ emoji: "📨", text: `${older} follow-up date${older === 1 ? "" : "s"} passed more than ${FOLLOW_UP_RECENT_DAYS} days ago. Open your job search to follow up, reset the date or close the job.`, href: "#job-search", urgent: false });
  if (input.packetsReady) {
    const n = input.packetsReady;
    items.push({ emoji: "📝", text: `${n} application packet${n === 1 ? " is" : "s are"} ready to review.`, href: "#packets", urgent: false });
  }
  if (input.quiet) items.push({ emoji: "🌙", text: `${input.quiet} application${input.quiet === 1 ? " has" : "s have"} had no change for 60+ days. Close the ones you have moved on from with the stage menu on each job.`, href: "#job-search", urgent: false });
  return items.toSorted((a, b) => Number(b.urgent) - Number(a.urgent));
}

/**
 * One plain sentence for the top of the numbers, only when it is the most important fact: ten or more
 * applications sent and none has a real reply on record. It says "on record", and counts the closed
 * applications whose reply date is missing, because a reply to one of those would not be counted yet.
 * Counts come from the same rules as the funnel. Nothing is predicted.
 */
export function repliesHeadline(all: PipelineRecord[], today: string): string | null {
  const f = funnel(all, today);
  if (f.sent < 10 || f.replied > 0) return null;
  const referred = all.filter((j) => wasSent(j) && j.referralStatus === "referred").length;
  const unknown = closedMissingReply(all).length;
  return [
    `None of your ${f.sent} applications has a real reply on record.`,
    unknown ? `${unknown} closed one${unknown === 1 ? " has" : "s have"} no reply date, so a reply to ${unknown === 1 ? "it is" : "any of them is"} not counted yet.` : "",
    referred ? `${referred} of them went in with a referral.` : "",
  ].filter(Boolean).join(" ");
}

/** The line under the "Real replies" tile. A missing reply date can only lower the rate, so say that when some are missing. */
export function replyTileNote(f: Pick<Funnel, "sent" | "replyRate">, missing: number): string {
  const base = f.replyRate === null ? "too few sent for a rate" : `${Math.round(f.replyRate * 100)}% of ${f.sent} sent`;
  if (missing <= 0) return base;
  return `${base} · ${missing} closed ${missing === 1 ? "has" : "have"} no reply date, so this may be low`;
}
