import "server-only";
import type { Assessment } from "@/lib/discovery/check";

/**
 * The packet the model writes, checked before anything is saved, and the file header the code adds itself.
 * The model writes only the five sections; the title, resume, posting and portfolio lines come from code, so a
 * model can never put a made-up link or file name into the packet.
 */

export type Label = "Strong" | "Good" | "Stretch";

export const SECTIONS = ["Verdict", "Where a hiring manager will push back", "Cover letter (draft)", "Gaps, stated honestly", "Before you apply"] as const;
export const CHOICES_MARKER = "=== RESUME CHOICES ===";
export const MAX_PACKET_CHARS = 20_000;

/** The label the existing checker's scores point to; the model must use it, not re-derive one. */
export function suggestedLabel(a: Pick<Assessment, "verdict" | "fit">): Label {
  if (a.verdict === "Skip") return "Stretch";
  return a.fit.score >= 4 ? "Strong" : a.fit.score >= 3 ? "Good" : "Stretch";
}

export type Validated = { ok: true; body: string } | { ok: false; reason: string };

const NUMBER = /\d[\d,]*(?:\.\d+)?/g;
const numbersIn = (t: string): Set<string> => new Set([...t.matchAll(NUMBER)].map((m) => m[0].replace(/,/g, "").replace(/\.$/, "")));

/**
 * `source` is the text the model was sent (posting, check results, profile). The letter may state only numbers found
 * there, and carries no links, emails or phone numbers at all: the header lines hold the posting and portfolio links.
 */
export function validatePacketBody(raw: string, label: Label, source = ""): Validated {
  let body = raw.trim();
  const fenced = body.match(/^```[a-z]*\n([\s\S]*?)\n```$/i);
  if (fenced) body = fenced[1].trim();
  if (body.length > MAX_PACKET_CHARS) return { ok: false, reason: "it was too long" };
  if (body.includes("—")) return { ok: false, reason: "it contained an em dash" };
  if (/https?:\/\/|\bwww\.|\]\(|\b[a-z0-9-]+\.(?:com|org|net|io|co|ai|dev|app|edu|gov|us)\b/i.test(body)) return { ok: false, reason: "it contained a link or web address" };
  if (/[\w.+-]+@[\w-]+\.[a-z]{2,}/i.test(body)) return { ok: false, reason: "it contained an email address" };
  if ([...body.matchAll(/\+?\d[\d\s().-]{8,}\d/g)].some((m) => m[0].replace(/\D/g, "").length >= 10)) return { ok: false, reason: "it contained a phone number" };
  const known = numbersIn(source);
  const stray = [...numbersIn(body.replace(/^\s*\d+\.\s/gm, ""))].find((n) => !known.has(n));
  if (stray) return { ok: false, reason: `it contained a number (${stray}) that is not in your data` };
  for (const m of body.matchAll(/\[[^\]]*\]/g)) {
    if (!/^\[YOURS: [^\]]{3,}\]$/.test(m[0])) return { ok: false, reason: "it contained a placeholder that is not a [YOURS: ...] note" };
  }
  if (/\{\{|\}\}|<[A-Za-z][^>]*>|\bTODO\b|\bTBD\b/.test(body)) return { ok: false, reason: "it contained a placeholder that is not a [YOURS: ...] note" };
  if (/^# /m.test(body)) return { ok: false, reason: "it had its own title line" };
  const headings = [...body.matchAll(/^## (.+?)\s*$/gm)].map((m) => m[1]);
  if (!body.startsWith("## Verdict") || headings.length !== SECTIONS.length || headings.some((h, i) => h !== SECTIONS[i])) {
    return { ok: false, reason: "its sections were not the five the packet needs, in order" };
  }
  const verdictLine = body.slice("## Verdict".length).split("\n").find((l) => l.trim()) ?? "";
  const bold = verdictLine.match(/^\*\*(Strong|Good|Stretch)\b[^*]*\*\*/);
  if (!bold) return { ok: false, reason: "the verdict did not start with a bold Strong, Good or Stretch" };
  if (bold[1] !== label) return { ok: false, reason: `the verdict said ${bold[1]} but the check says ${label}` };
  const letter = body.split(/^## /m).find((s) => s.startsWith("Cover letter")) ?? "";
  if (letter.slice(letter.indexOf("\n") + 1).trim().length < 40) return { ok: false, reason: "the cover letter was empty" };
  return { ok: true, body };
}

/** The packet text and, after the marker, the resume choices json (null when absent or not valid json). */
export function splitModelOutput(text: string): { packet: string; choices: unknown } {
  const i = text.indexOf(CHOICES_MARKER);
  if (i < 0) return { packet: text.trim(), choices: null };
  const packet = text.slice(0, i).trim();
  let rest = text.slice(i + CHOICES_MARKER.length).trim();
  const fenced = rest.match(/^```[a-z]*\n([\s\S]*?)\n```$/i);
  if (fenced) rest = fenced[1].trim();
  try {
    return { packet, choices: JSON.parse(rest) as unknown };
  } catch {
    return { packet, choices: null };
  }
}

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/** The whole file. Lines with nothing to say are left out; there is never a pipeline id (nothing is added to the pipeline). */
export function assemblePacket(o: {
  company: string;
  title: string;
  jobId: string;
  resumeFile: string | null;
  postingUrl: string | undefined;
  portfolioLink: string | null;
  body: string;
}): string {
  const name = [oneLine(o.company), oneLine(o.title)].filter(Boolean).join(", ");
  return [
    `# ${name} (job ${o.jobId})`,
    "",
    "DRAFT for Hillary's review. Nothing here has been sent or submitted. Edit this file in place; do not make copies.",
    ...(o.resumeFile ? [`resume: ${o.resumeFile}`] : []),
    ...(o.postingUrl ? [`posting: ${o.postingUrl}`] : []),
    ...(o.portfolioLink ? [`portfolio link for this application: ${o.portfolioLink}`] : []),
    "",
    o.body.trim(),
    "",
  ].join("\n");
}
