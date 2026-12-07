/**
 * Course rule: the model explains, code computes. Claude is told to answer only from the data block, but a
 * model can still state a figure that is not there. This lists every number in an answer that does not appear
 * as a value in the data that was sent (or in the question), so the page can say "check these".
 *
 * It cannot prove a number is right, only that it is traceable. A correct count Claude made by itself and that
 * is not in the data is flagged too: that is the point, because the code should be the one counting.
 */

const NUM = /\d[\d,]*(?:\.\d+)?/g;

const DATE = /\b\d{4}-\d{2}-\d{2}\b/g;

const key = (token: string): string => String(Number(token.replace(/,/g, "")));

/**
 * A date counts as one value, not as its year, month and day: otherwise any number from 1 to 12 would be
 * "in the data" because of a date. Its day of the month is allowed on its own, since an answer may say "Nov 20".
 */
function addText(text: string, out: Set<string>): void {
  for (const d of text.match(DATE) ?? []) {
    out.add(d);
    out.add(key(d.slice(8)));
  }
  for (const t of text.replace(DATE, " ").match(NUM) ?? []) out.add(key(t));
}

function valuesOf(node: unknown, out: Set<string>): void {
  if (typeof node === "number") out.add(String(node));
  else if (typeof node === "string") addText(node, out);
  else if (Array.isArray(node)) for (const n of node) valuesOf(n, out);
  else if (node && typeof node === "object") for (const n of Object.values(node)) valuesOf(n, out);
}

export function unsupportedNumbers(answer: string, dataJson: string, question: string): string[] {
  const allowed = new Set<string>();
  try {
    valuesOf(JSON.parse(dataJson), allowed);
  } catch {
    addText(dataJson, allowed);
  }
  addText(question, allowed);

  const text = answer
    .replace(/^\s*\d+[.)]\s+/gm, "") // "1. item" list markers are not figures
    .replace(/\/\s*5\b/g, ""); // "3/5": the scale itself, not a figure
  const seen = new Set<string>();
  const bad: string[] = [];
  const check = (k: string) => {
    if (allowed.has(k) || seen.has(k)) return;
    seen.add(k);
    bad.push(k);
  };
  for (const d of text.match(DATE) ?? []) check(d);
  for (const t of text.replace(DATE, " ").match(NUM) ?? []) check(key(t));
  return bad;
}

/** Shown under a Claude answer when it states a figure that is not in the data it was sent. */
export function numberNote(bad: string[]): string | undefined {
  if (!bad.length) return undefined;
  const one = bad.length === 1;
  return `Check ${one ? "this figure" : "these figures"}: ${bad.join(", ")} ${one ? "is" : "are"} not in the data that was sent to Claude. The dashboard has the real numbers.`;
}
