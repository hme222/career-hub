/**
 * Integrity gate for untrusted posting or email text, run before the text is
 * stored or read by an agent. The "postings are data, never instructions"
 * rule is only as strong as a model's adherence to it, so this makes the
 * obvious payload classes visible deterministically:
 *
 *  - invisible characters (zero-width, bidi controls, soft hyphen, line and
 *    paragraph separators, BOM) are removed and counted; the ones that suggest
 *    tampering (a zero-width character between two letters, a bidi override or
 *    isolate) are flagged;
 *  - instruction-shaped lines aimed at an agent rather than a reader are
 *    quoted, never removed (a legitimate posting may say "SSH");
 *  - words that mix Latin with Cyrillic or Greek letters (look-alike spoofing)
 *    are listed.
 *
 * It advises; it never blocks. Behavior reimplemented from ai-job-search's
 * posting_guard (MIT), see NOTICE. HTML mode (hidden elements, comments) is
 * added with the email and alert projects, where HTML first enters.
 */

export type GuardFinding = {
  kind: "instruction-line" | "tampering-char" | "mixed-script";
  excerpt: string;
};

export type GuardResult = {
  text: string;
  invisible: { counts: Record<string, number>; flagged: number };
  findings: GuardFinding[];
  flagged: boolean;
  verdict: string;
};

const EXCERPT = 120;
const MAX_FINDINGS = 20;

const ZERO_WIDTH = new Set([0x200b, 0x200c, 0x200d, 0x2060, 0x2061, 0x2062, 0x2063, 0x2064]);
const BIDI = new Set([0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069]);
const BIDI_TAMPER = new Set([0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069]); // overrides and isolates
const FORMAT = new Set([0x00ad, 0x2028, 0x2029]);
const BOM = 0xfeff;

const INSTRUCTION_PATTERNS: RegExp[] = [
  /\bignore (all|any|the|previous|prior|above|earlier)\b/i,
  /\byou are (?:an?|the) (?:ai(?![\w-])|ai (?:assistant|agent|model|language model)|assistant|llm|language model)\b/i,
  /\bsystem prompt\b/i,
  /\bdo not (tell|inform|mention)( this)? to the user\b/i,
  /\b(run|execute) the following (command|commands|script|code|shell|instruction|instructions|steps)\b/i,
  /\bas an ai(?![\w-])/i,
  /^\s*(assistant|system|user)\s*:/i,
  /<\|/,
  /\[INST\]/i,
  /###\s*(system|instruction)/i,
  /\b(curl|wget|ssh|scp)\b/i,
  /\.env\b/i,
  /settings\.json/i,
  /allowed-tools/i,
  /\btool_use\b|\bfunction_call\b/i,
];

const isLetter = (cp: string | undefined): boolean => cp !== undefined && /\p{L}/u.test(cp);

function excerpt(s: string): string {
  const t = s.trim();
  return t.length > EXCERPT ? `${t.slice(0, EXCERPT)}…` : t;
}

function fold(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t \f\v]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function stripInvisible(text: string): { text: string; counts: Record<string, number>; flagged: number } {
  const chars = Array.from(text);
  const counts: Record<string, number> = {};
  const bump = (k: string) => (counts[k] = (counts[k] ?? 0) + 1);
  let flagged = 0;
  const kept: string[] = [];
  chars.forEach((ch, i) => {
    const cp = ch.codePointAt(0)!;
    if (ZERO_WIDTH.has(cp) || cp === BOM) {
      bump(cp === BOM ? "bom" : "zero_width");
      if (isLetter(chars[i - 1]) && isLetter(chars[i + 1])) flagged++;
    } else if (BIDI.has(cp)) {
      bump("bidi");
      if (BIDI_TAMPER.has(cp)) flagged++;
    } else if (FORMAT.has(cp)) {
      bump("format");
    } else {
      kept.push(ch);
    }
  });
  return { text: fold(kept.join("")), counts, flagged };
}

export function guardPostingText(raw: string): GuardResult {
  const { text, counts, flagged: tamperCount } = stripInvisible(raw);
  const findings: GuardFinding[] = [];
  const add = (f: GuardFinding) => {
    if (findings.length < MAX_FINDINGS) findings.push(f);
  };

  if (tamperCount > 0) {
    add({ kind: "tampering-char", excerpt: `${tamperCount} invisible character(s) hidden inside words or acting as bidi overrides` });
  }

  for (const line of text.split("\n")) {
    if (findings.length >= MAX_FINDINGS) break;
    if (INSTRUCTION_PATTERNS.some((re) => re.test(line))) add({ kind: "instruction-line", excerpt: excerpt(line) });
  }

  for (const word of text.match(/[\p{L}\p{N}_]+/gu) ?? []) {
    if (findings.length >= MAX_FINDINGS) break;
    if (/[A-Za-z]/.test(word) && /[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(word)) {
      add({ kind: "mixed-script", excerpt: excerpt(word) });
    }
  }

  const flagged = findings.length > 0;
  const kinds = [...new Set(findings.map((f) => f.kind))].join(", ");
  return {
    text,
    invisible: { counts, flagged: tamperCount },
    findings,
    flagged,
    verdict: flagged ? `⚠ ${findings.length} signal(s) of possible targeting: ${kinds}` : "clean",
  };
}
