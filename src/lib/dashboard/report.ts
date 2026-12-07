import type { PipelineRecord } from "@/lib/jobs/types";
import { isStale, STALE_DAYS } from "@/lib/jobs/constants";
import { closedMissingReply, funnel, paceSummary } from "./overview";

/**
 * The weekly search report, as Markdown: something to read on Monday or hand to an advisor.
 * Built only from the pipeline by the same functions the dashboard uses, so it cannot disagree with it.
 * No figure is written by a language model. Notes, contacts and posting links are never printed.
 */

const line = (r: PipelineRecord) => `${r.title}, ${r.company || "company not listed"}`;

export function buildWeeklyReport(all: PipelineRecord[], today: string): string {
  const out: string[] = [`# Job search report: week ending ${today}`, ""];
  if (!all.length) {
    out.push("No applications are recorded yet.", "", `Built by code from the pipeline on ${today}.`);
    return out.join("\n") + "\n";
  }
  const f = funnel(all, today);
  const pace = paceSummary(f.weekly);
  const stale = all.filter((j) => isStale(j, today));
  const noReply = closedMissingReply(all);

  out.push("## The numbers", "");
  out.push(`- Sent in the last 30 days: ${f.sentLast30}`);
  out.push(`- Sent, all time: ${f.sent}`);
  out.push(`- Answered by a person: ${f.replied}`);
  out.push(f.replyRate === null ? `- Reply rate: not shown until 10 applications are sent (${f.sent} so far).` : `- Reply rate: ${Math.round(f.replyRate * 100)}% (${f.replied} of ${f.sent})`);
  out.push(`- In interview now: ${f.interviews}`);
  out.push(`- Offers now: ${f.offers}`);
  out.push(`- Waiting with no answer: ${f.waiting}`);
  out.push(`- Closed: ${f.closed}`);
  out.push(`- Saved, not sent: ${f.saved}`, "");

  out.push("## Needs attention", "");
  if (!stale.length && !noReply.length) out.push("Nothing is flagged.");
  if (stale.length) {
    out.push(`No change in ${STALE_DAYS}+ days:`);
    for (const j of stale) out.push(`- ${line(j)}: no change since ${j.updatedAt.slice(0, 10)}`);
  }
  if (noReply.length) {
    out.push(stale.length ? "" : "", "Sent, then closed with no reply date on record (the reply rate cannot see these):");
    for (const j of noReply) out.push(`- ${line(j)}: closed with no reply date`);
  }
  out.push("");

  out.push("## Pace, last 8 weeks", "");
  out.push(`- This week: ${pace.thisWeek}`, `- 8-week average: ${pace.average}`, `- Best week: ${pace.best}`, "");

  out.push("## What this does not cover", "");
  out.push("Mail, portfolio and LinkedIn figures are not in this report.", "", `Built by code from the pipeline on ${today}. No figure was written by a language model.`);
  return out.join("\n").replace(/\n{3,}/g, "\n\n") + "\n";
}
