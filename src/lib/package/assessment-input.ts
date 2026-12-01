import "server-only";
import { z } from "zod";
import { DECISIONS } from "@/lib/discovery/decide";
import type { Assessment } from "@/lib/discovery/check";

/**
 * /check hands its Assessment to the page, and the page hands it back with the "Draft my package" button, so the
 * packet reuses the verdict and fit facts instead of re-deriving them. It comes back through a form field, so it is
 * parsed strictly: known keys only, bounded strings and lists, and anything off is refused.
 */

const s = (max: number) => z.string().max(max);
const list = (max = 30, len = 600) => z.array(s(len)).max(max);
const score = z.number().int().min(1).max(5);

const Schema = z.object({
  checkedOn: s(20),
  title: s(300),
  company: s(300),
  verdict: z.enum(DECISIONS),
  headline: s(600),
  reply: z.object({ score, meaning: s(600), reasons: list(), raise: list() }),
  fit: z.object({ score, meaning: s(600), reasons: list() }),
  knockouts: z.array(z.object({ item: s(200), posting: s(600), status: z.enum(["ok", "watch", "block", "info"]), note: s(600) })).max(30),
  matched: list(60, 200),
  gaps: list(),
  listing: z.object({ verdict: s(40), signals: list() }),
  alreadyTracked: z.boolean(),
  notTargetRole: z.boolean(),
  nextSteps: list(),
});

export function parseAssessment(text: string): Assessment | null {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  const r = Schema.safeParse(json);
  return r.success ? r.data : null;
}
