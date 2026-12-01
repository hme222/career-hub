import type { MailItem } from "@/lib/dashboard/gmail";
import type { PipelineRecord } from "@/lib/jobs/types";
import { norm, type ScoreContext, type Warmth } from "./score";

const GENERIC = /^(greenhouse|ashby|lever|workday|myworkday|nyc|gmail|substack)/i;
const OPEN_STAGES = ["applied", "replied", "interview", "offer"];

/** What the pipeline and recent confirmation emails already say about each company. */
export function buildContext(
  pipeline: PipelineRecord[],
  mail: MailItem[],
  postings: Map<string, string> = new Map(),
  now: Date = new Date(),
): ScoreContext {
  const warm = new Map<string, Warmth>();
  const applied = new Set<string>();
  const trackedKeys = new Set<string>();
  const closedKeys = new Set<string>();
  for (const j of pipeline) {
    const c = norm(j.company);
    // A job you only saved is still a candidate; it is not "already applied". Nor is one closed straight from Saved.
    const neverApplied = j.stage === "saved" || j.stage === "fit-checked" || (j.stage === "closed" && !j.appliedOn);
    if (!neverApplied) trackedKeys.add(j.jobKey);
    else if (j.stage === "closed") closedKeys.add(j.jobKey);
    if (OPEN_STAGES.includes(j.stage)) applied.add(c);
    if (j.referralStatus === "referred") warm.set(c, "referred");
    else if (j.contactName && !warm.has(c)) warm.set(c, "contact");
  }
  for (const m of mail) {
    if (m.status === "applied" && !GENERIC.test(m.company)) applied.add(norm(m.company));
  }
  return { now, warm, applied, trackedKeys, closedKeys, postings };
}
