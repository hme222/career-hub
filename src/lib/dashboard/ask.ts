import type { LinkedInMailStat, MailItem, MercorMail } from "./gmail";
import type { PortfolioStats } from "./vercel";
import { insights, periodChange } from "./portfolio-insight";
import type { Scored } from "@/lib/discovery/score";
import type { PipelineRecord } from "@/lib/jobs/types";

/**
 * "Ask your hub": a local keyword helper, not a language model. It matches a
 * question to one of a few topics and answers from data already on this Mac.
 * Nothing leaves the machine, and it says so when it does not understand.
 */

export type Intent = "applied" | "closed" | "waiting" | "best" | "interim" | "portfolio" | "linkedin" | "mercor" | "profile" | "help";

const RULES: [Intent, RegExp][] = [
  ["profile", /\b(profile|missing|fill in|still need)\b/],
  ["mercor", /\bmercor|part[- ]?time work|odin\b/],
  ["linkedin", /\blinkedin|impressions\b/],
  ["portfolio", /\b(portfolio|visitor|visits|traffic|page ?views?|site)\b/],
  ["interim", /\b(interim|contract|part[- ]?time|temp)\b/],
  ["closed", /\b(closed|reject\w*|passes|declined|turned down)\b/],
  ["waiting", /\b(waiting|heard back|replied|replies|reply|responded|responses?|no word)\b/],
  ["best", /\b(best|match|matches|apply to|worth|recommend|new jobs?|jobs? for me|full[- ]?time)\b/],
  ["applied", /\b(applied|applications?|pipeline|how many|status|where am i)\b/],
];

export function detectIntent(q: string): Intent {
  const t = q.toLowerCase();
  return RULES.find(([, re]) => re.test(t))?.[0] ?? "help";
}

export const HELP =
  "I can answer: how many applications you have out, who has gone quiet or replied, which jobs are closed, your best matches, interim (contract) options, how your portfolio and LinkedIn are doing, Mercor, and what is missing from your profile. I match keywords, so short questions work best.";

export const SUGGESTIONS = ["Where do my applications stand?", "What are my best matches?", "Who has replied?", "How is my portfolio doing?", "What is missing from my profile?"];

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export function answerApplied(jobs: PipelineRecord[]): string[] {
  if (!jobs.length) return ["Your pipeline is empty."];
  const out = jobs.filter((j) => ["applied", "replied", "interview", "offer"].includes(j.stage));
  const closed = jobs.filter((j) => j.stage === "closed").length;
  const saved = jobs.filter((j) => j.stage === "saved" || j.stage === "fit-checked").length;
  const lines = [`${plural(out.length, "application")} out, ${closed} closed, ${saved} saved for later.`];
  for (const j of out.toSorted((a, b) => (b.appliedOn ?? "").localeCompare(a.appliedOn ?? "")).slice(0, 8)) {
    lines.push(`${j.title}, ${j.company} (${j.stage}${j.appliedOn ? `, applied ${j.appliedOn}` : ""})`);
  }
  return lines;
}

export function answerClosed(jobs: PipelineRecord[], mail: MailItem[]): string[] {
  const closed = jobs.filter((j) => j.stage === "closed");
  const rej = mail.filter((m) => m.status === "rejected");
  const lines = [`${plural(closed.length, "job")} closed in your pipeline; ${plural(rej.length, "rejection email")} in your inbox.`];
  for (const j of closed) lines.push(`${j.title}, ${j.company}`);
  return lines;
}

export function answerWaiting(mail: MailItem[], jobs: PipelineRecord[]): string[] {
  const needs = mail.filter((m) => m.status === "offer" || m.status === "interview");
  const waiting = mail.filter((m) => m.status === "applied");
  const rej = mail.filter((m) => m.status === "rejected");
  const lines = [needs.length ? `${plural(needs.length, "email")} may need a reply from you.` : "No replies are waiting on you.", `${waiting.length} application confirmations with no answer yet, ${rej.length} rejections.`];
  for (const m of needs) lines.push(`Needs you: ${m.company}, ${m.subject}`);
  if (!mail.length && jobs.length) lines.push("I could not read your inbox right now.");
  return lines;
}

export function answerBest(best: Scored[], fallback: boolean, interimCount: number): string[] {
  if (!best.length) return ["Nothing scores 3 or higher right now."];
  const lines = [fallback ? "Nothing scores 4 yet. The nearest full-time matches:" : "Full-time roles worth applying to now:"];
  for (const j of best.slice(0, 5)) lines.push(`reply chance ${j.score}/5, background fit ${j.fit}/5: ${j.title}, ${j.company || "company not listed"}. ${j.next}.`);
  if (interimCount) lines.push(`${plural(interimCount, "interim option")} (contract or part-time) sit below on the dashboard.`);
  lines.push("An estimate, not a prediction.");
  return lines;
}

export function answerInterim(interim: Scored[]): string[] {
  if (!interim.length) return ["No contract or part-time listings right now."];
  return ["Interim options, best first:", ...interim.map((j) => `${j.title}, ${j.company || "company not listed"} (${j.source})`)];
}

export function answerPortfolio(stats: PortfolioStats, appliedOn: string[], today: string): string[] {
  const change = periodChange(stats.history, today);
  return [`${stats.visitors} visitors and ${stats.pageviews} page views in the last 30 days${change.visitors !== null ? `, ${change.visitors >= 0 ? "up" : "down"} ${Math.abs(change.visitors)}% on the month before` : ""}.`, ...insights(stats, appliedOn, today).slice(0, 3)];
}

export function answerLinkedIn(stats: LinkedInMailStat[]): string[] {
  const s = stats[0];
  return s ? [`${s.value.toLocaleString()} ${s.label} in the LinkedIn email from ${s.date.slice(0, 10)}.`, "LinkedIn only emails these now and then."] : ["No LinkedIn analytics emails found in the last 120 days."];
}

export function answerMercor(items: MercorMail[]): string[] {
  const payout = items.find((m) => m.kind === "payout");
  const paused = items.find((m) => m.kind === "paused");
  if (!items.length) return ["No Mercor email in the last 90 days."];
  return [payout ? `Last payout notice: ${payout.date.slice(0, 10)}.` : "No payout notice found.", paused ? `Paused notice: ${paused.date.slice(0, 10)} ("${paused.subject}"). I have not read the email body.` : "No pause notice."];
}

export function answerProfile(missingLabels: string[]): string[] {
  return missingLabels.length ? [`${plural(missingLabels.length, "item")} still missing: ${missingLabels.join(", ")}.`] : ["Nothing is missing from your profile."];
}
