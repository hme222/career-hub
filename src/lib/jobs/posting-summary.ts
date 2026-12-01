import { yearsAsked } from "@/lib/discovery/fit";

/**
 * A short summary built only from a posting's own text, by plain extraction
 * (no model, no key, no cost). The text is a stranger's writing and is only
 * ever searched and copied, never followed. Every summary sentence is a
 * sentence of the posting, word for word; nothing is added or reworded.
 */

export type PostingSummary = {
  /** One or two sentences copied from the posting about what the role does; absent when the text has none. */
  summary?: string;
  /** The most years of experience the posting mentions for the work. */
  experience?: string;
  /** Pay range stated in the posting text. */
  pay?: string;
};

const SECTION = /\b(about the (?:role|job|position|opportunity|team)|the role|role overview|job summary|position summary|the opportunity|what you(?:'|’)ll do|your role|responsibilities|overview|job description|summary)\b[:\s]*/i;
const ROLE_VERBS = /\b(you will|you(?:'|’)ll|you would|seeking|looking for|looking to hire|responsible for|will be (?:responsible|working|leading|designing)|join(?:ing)? (?:us|our|the)|we(?:'|’)re hiring|work(?:s|ing)? (?:closely|with|across))\b/i;
const MAX_SENTENCE = 260;
const MAX_TOTAL = 420;
/**
 * Legal and privacy boilerplate that says nothing about the role: equal-opportunity statements,
 * accommodation notices, data-protection notices, e-verify and similar. Never used as a summary.
 */
const BOILERPLATE =
  /\b(equal (?:employment )?opportunity|qualified applicants|regardless of (?:race|age|sex|gender|religion)|without regard to|veteran status|protected (?:class|characteristic|veteran)|reasonable accommodation|e-verify|personal (?:information|data)|data subject|privacy (?:notice|policy)|your rights|gdpr|ccpa|background check|affirmative action|pay transparency)\b/i;

function sentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"“(])/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 40 && s.length <= MAX_SENTENCE && !BOILERPLATE.test(s));
}

function payIn(text: string): string | undefined {
  const m = text.match(/\$\s?\d{2,3}(?:,\d{3}|(?:\.\d+)?\s?[kK])\s?(?:[-–—]|to)\s?\$?\s?\d{2,3}(?:,\d{3}|(?:\.\d+)?\s?[kK])(?:\s?(?:USD|per year|\/\s?(?:yr|year|hour|hr)))?/);
  return m?.[0].replace(/\s+/g, " ");
}

export function summarizePosting(text: string | null | undefined): PostingSummary {
  if (!text || text.trim().length < 80) return {};
  const marker = text.match(SECTION);
  const body = marker?.index !== undefined ? text.slice(marker.index + marker[0].length) : text;
  const pool = sentences(body);
  const picked: string[] = [];
  const first = pool.find((s) => ROLE_VERBS.test(s)) ?? (marker ? pool[0] : undefined);
  if (first) picked.push(first);
  if (first) {
    const next = pool[pool.indexOf(first) + 1];
    if (next && first.length + next.length <= MAX_TOTAL) picked.push(next);
  }
  const years = yearsAsked(text);
  return {
    summary: picked.length ? picked.join(" ") : undefined,
    experience: years ? `Up to ${years} years mentioned` : undefined,
    pay: payIn(text),
  };
}
