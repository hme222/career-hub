import type { Listing } from "./parse";

/**
 * How well the owner's background fits a role, 1 to 5. This is separate from
 * the chance of a reply: fit asks "does her background match what the job
 * needs", reply chance asks "will a cold application be answered".
 *
 * With the posting text it compares what the job asks for against what her
 * resume can show. With only the title it is a weaker read and says so. The
 * facts used here are the ones already on her resume and profile; nothing is
 * assumed beyond them. Rules are plain and listed, not a model.
 */

export type FitBasis = "posting" | "title";

export type Fit = {
  /** 1 (poor) to 5 (strong). */
  score: number;
  basis: FitBasis;
  reasons: string[];
};

export const FIT_MEANING: Record<number, string> = {
  5: "Strong: your background matches what they ask for.",
  4: "Good: most of what they ask for is on your resume.",
  3: "Partial: some match, with real gaps to name.",
  2: "Thin: the posting asks for a lot your resume does not show.",
  1: "Poor: the role needs experience you do not have yet.",
};

/** Skills and tools that are true for her today (resume, profile, and what she has confirmed). */
const SHE_HAS: [string, RegExp][] = [
  ["Figma", /\bfigma\b/i],
  ["prototyping", /\bprototyp\w*/i],
  ["usability testing", /\busability (testing|tests?|studies|study)\b/i],
  ["user interviews", /\b(user |customer )?interview\w*/i],
  ["user research", /\buser research\b|\bux research\b/i],
  ["journey mapping", /\bjourney map\w*|service blueprint\w*/i],
  ["accessibility", /\baccessib\w+|\bwcag\b/i],
  ["design systems", /\bdesign system\w*|\bstorybook\b|\bcomponent librar\w+/i],
  ["React", /\breact\b/i],
  ["SQL or Tableau", /\bsql\b|\btableau\b/i],
  ["workflow design", /\bworkflow\w*|\bservice design\b/i],
];

/** Things she cannot show yet. Each one the posting leans on lowers fit. */
const SHE_LACKS: [string, RegExp][] = [
  ["native iOS or Android", /\b(swift|kotlin|swiftui|native (ios|android)|ios and android apps)\b/i],
  ["motion design", /\b(after effects|rive|protopie|lottie|motion design)\b/i],
  ["brand or illustration", /\b(illustration|brand design|brand identity)\b/i],
  ["game design", /\b(game design|gaming industry|video games?)\b/i],
  ["a quantitative research or data science background", /\b(statistics|statistical|a\/b test\w*|experimentation platform)\b/i],
];

const HEALTH_SOURCE = "\\b(health\\w*|clinical|patient\\w*|telehealth|medical|hospital|pharma\\w*|care team|provider)\\b";
/** How many health-setting words a text uses. The one health pattern, shared with the reply score. */
export const healthCount = (t: string): number => (t.match(new RegExp(HEALTH_SOURCE, "gi")) ?? []).length;
/** A posting reads as a health setting when it uses at least this many health words; one benefits line is not enough. */
export const HEALTH_POSTING_MIN = 3;

/** The largest "N+ years" figure that sits near design, research or product words. */
export function yearsAsked(text: string): number | null {
  return readYears(text)?.years ?? null;
}

/**
 * The same figure as yearsAsked, plus whether the posting asked for that many or more ("5+", "[3+]",
 * "7 years or more", "at least 6 years"). An exact or ranged figure ("6 years", "3-5 years") is not "or more".
 */
export function readYears(text: string): { years: number; orMore: boolean } | null {
  let best: { years: number; orMore: boolean } | null = null;
  for (const m of text.matchAll(/\[?(\d{1,2})\s*\+?\s*\]?\s*\+?\s*(?:(?:-|\u2013|to)\s*(\d{1,2})\s*)?years?[^.\n]{0,80}/gi)) {
    const before = text.slice(Math.max(0, (m.index ?? 0) - 60), m.index);
    if (!/\b(design\w*|research\w*|ux|ui|product\w*|interaction|usability|experience)\b/i.test(m[0] + before)) continue;
    const years = Number(m[2] ?? m[1]);
    const head = m[0].slice(0, m[0].search(/years?/i));
    const orMore = m[2] === undefined && (head.includes("+") || /^years?\s+(?:or more|plus)\b/i.test(m[0].slice(head.length)) || /\b(at least|minimum of|min\.?)\s*$/i.test(before));
    if (!best || years > best.years) best = { years, orMore };
    else if (years === best.years) best = { years, orMore: best.orMore || orMore };
  }
  return best;
}

/** "6+ years" only when the posting said "+" or "or more"; otherwise "6 years". Shared wording for fit, reply and /check. */
export const yearsPhrase = (years: number, orMore: boolean): string => `${years}${orMore ? "+" : ""} years`;

function level(title: string): "entry" | "mid" | "senior" | "lead" {
  if (/\b(lead|manager|head|founding)\b/i.test(title)) return "lead";
  if (/\b(senior|sr\.?)\b/i.test(title)) return "senior";
  if (/\b(junior|jr\.?|associate|entry|new grad)\b/i.test(title)) return "entry";
  return "mid";
}

/** The skills and tools in a posting that her resume can back up, and the things it leans on that she cannot show yet. */
export function skillMatches(text: string): { has: string[]; lacks: string[] } {
  return {
    has: SHE_HAS.filter(([, re]) => re.test(text)).map(([n]) => n),
    lacks: SHE_LACKS.filter(([, re]) => re.test(text)).map(([n]) => n),
  };
}

export function fitFor(l: Pick<Listing, "title" | "company" | "family">, postingText?: string | null): Fit {
  const reasons: string[] = [];
  let pts = 3;
  const lv = level(l.title);
  if (lv === "entry") {
    pts += 1;
    reasons.push("An entry-level title, which suits a recent move into UX.");
  } else if (lv === "senior") {
    pts -= 1;
    reasons.push("A senior title: your UX work is recent and mostly concept stage.");
  } else if (lv === "lead") {
    pts -= 2;
    reasons.push("A lead or manager title, which asks for years of leading design work.");
  }

  if (!postingText) {
    if (healthCount(`${l.company} ${l.title}`) > 0) {
      pts += 1;
      reasons.push("A health setting, where your MSK and Epic experience reads as relevant.");
    }
    reasons.push("Read from the title only. Open the posting to check what they ask for.");
    return { score: Math.min(5, Math.max(1, pts)), basis: "title", reasons };
  }

  const read = readYears(postingText);
  const years = read?.years ?? null;
  if (read && years !== null) {
    if (years >= 5) {
      pts -= 2;
      reasons.push(`Asks for ${yearsPhrase(years, read.orMore)} in the field, which your resume does not show.`);
    } else if (years >= 3) {
      pts -= 1;
      reasons.push(`Asks for ${yearsPhrase(years, read.orMore)} in the field. Your UX work is projects and a study, not a titled role.`);
    } else if (years <= 2) {
      pts += 1;
      reasons.push(`Asks for ${years} years or fewer, and accepts projects or independent work.`);
    }
  }

  if (healthCount(postingText) >= HEALTH_POSTING_MIN) {
    pts += 1;
    reasons.push("A healthcare setting, which is where most of your experience is.");
  }

  const has = SHE_HAS.filter(([, re]) => re.test(postingText)).map(([n]) => n);
  if (has.length >= 5) {
    pts += 1;
    reasons.push(`Asks for things you can show: ${has.slice(0, 4).join(", ")}.`);
  } else if (has.length <= 1) {
    pts -= 1;
    reasons.push("Little of what the posting asks for appears on your resume.");
  }

  const lacks = SHE_LACKS.filter(([, re]) => re.test(postingText)).map(([n]) => n);
  if (lacks.length) {
    pts -= Math.min(2, lacks.length);
    reasons.push(`Leans on ${lacks.slice(0, 2).join(" and ")}, which you cannot show yet.`);
  }

  return { score: Math.min(5, Math.max(1, pts)), basis: "posting", reasons };
}
