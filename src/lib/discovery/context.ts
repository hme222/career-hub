import { readFile } from "node:fs/promises";
import path from "node:path";
import type { MailItem } from "@/lib/dashboard/gmail";
import type { PipelineRecord } from "@/lib/jobs/types";
import type { RoleFamily } from "./parse";
import { DEFAULT_WANT, norm, type ScoreContext, type Warmth } from "./score";

const PREFS = path.join(process.cwd(), ".data", "discovery-prefs.json");

/** How much the owner wants each role family (1 to 5). Edit .data/discovery-prefs.json: {"want": {"UX Engineer": 5}}. */
export async function loadWant(): Promise<Record<RoleFamily, number>> {
  try {
    const raw = JSON.parse(await readFile(PREFS, "utf8")) as { want?: Partial<Record<RoleFamily, number>> };
    const out = { ...DEFAULT_WANT };
    for (const k of Object.keys(out) as RoleFamily[]) {
      const v = raw.want?.[k];
      if (typeof v === "number" && v >= 1 && v <= 5) out[k] = Math.round(v);
    }
    return out;
  } catch {
    return { ...DEFAULT_WANT };
  }
}

const GENERIC = /^(greenhouse|ashby|lever|workday|myworkday|nyc|gmail|substack)/i;
const OPEN_STAGES = ["applied", "replied", "interview", "offer"];

/** What the pipeline and recent confirmation emails already say about each company. */
export function buildContext(
  pipeline: PipelineRecord[],
  mail: MailItem[],
  want: Record<RoleFamily, number>,
  now: Date = new Date(),
): ScoreContext {
  const warm = new Map<string, Warmth>();
  const applied = new Set<string>();
  const trackedKeys = new Set<string>();
  for (const j of pipeline) {
    const c = norm(j.company);
    trackedKeys.add(j.jobKey);
    if (OPEN_STAGES.includes(j.stage)) applied.add(c);
    if (j.referralStatus === "referred") warm.set(c, "referred");
    else if (j.contactName && !warm.has(c)) warm.set(c, "contact");
  }
  for (const m of mail) {
    if (m.status === "applied" && !GENERIC.test(m.company)) applied.add(norm(m.company));
  }
  return { now, warm, applied, trackedKeys, want };
}
