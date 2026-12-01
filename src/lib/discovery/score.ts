import { jobKey } from "@/lib/jobs/job-key";
import { blockersOf, decide, type Decision } from "./decide";
import { FIT_MEANING, fitFor, HEALTH_POSTING_MIN, healthCount, readYears, yearsPhrase, type FitBasis } from "./fit";
import type { Listing } from "./parse";

/**
 * Reply-likelihood estimate for one listing, 1 to 5, from signals visible in
 * the newsletter or alert email. It is an estimate, never a probability: a
 * cold application to a strong match still usually gets no human reply, so a
 * cold listing is capped at 4 and a 5 needs a warm path. There is no outcome
 * history yet (one application with a referral, no reply), so the levels carry
 * plain-words meanings only and the weights are a first guess to adjust.
 * Spec: Revision 4 (recruiter feedback adopted).
 */

export type Warmth = "referred" | "contact";

export type ScoreContext = {
  now: Date;
  /** Normalized company name -> best warm path known from the pipeline. */
  warm: Map<string, Warmth>;
  /** Normalized company names where an application is already on record. */
  applied: Set<string>;
  /** Job keys already in the pipeline. */
  trackedKeys: Set<string>;
  /** Job keys she closed straight from Saved, without applying: kept out of the lists, but not "already applied". */
  closedKeys?: Set<string>;
  /**
   * True only on Check a job, where the posting text is the whole posting. The dashboard's fetched text is one
   * ATS field (pay and team lines often sit elsewhere), so the fake-listing check would fire for structural reasons.
   */
  fullPosting?: boolean;
  /** Posting text by listing link, for the listings whose posting could be read. */
  postings: Map<string, string>;
};

export type Scored = Listing & {
  score: number;
  meaning: string;
  /** How well her background fits the role, 1 to 5. Separate from the chance of a reply. */
  fit: number;
  fitMeaning: string;
  fitReasons: string[];
  fitBasis: FitBasis;
  reasons: string[];
  raise: string[];
  /** From the shared rule in decide.ts, the same one Check a job uses. */
  next: Decision;
  alreadyApplied: boolean;
  /** She closed this job straight from Saved (never applied). */
  closedUnapplied: boolean;
  /** Years of experience asked: the listing's own figure, else read from the posting text; null when neither says. */
  yearsAsked: number | null;
  /** The listing or posting asked for that many years "or more" ("5+"), not an exact figure. */
  yearsOrMore: boolean;
  /** 5+ years asked, contract or part-time, or a posting that looks fake (see blockersOf). */
  blocked: boolean;
  /** Why it is blocked, in one short line; null when it is not. */
  blockReason: string | null;
};

/** The years figure both the dashboard and Check a job use. */
export function yearsFor(l: Pick<Listing, "yearsExperience">, text: string | null): { years: number; orMore: boolean } | null {
  const own = l.yearsExperience?.match(/\d+/)?.[0];
  if (own !== undefined) return { years: Number(own), orMore: /\+|or more|plus/i.test(l.yearsExperience ?? "") };
  return text ? readYears(text) : null;
}

export const MEANING: Record<number, string> = {
  5: "Strong: a warm path plus a good match.",
  4: "Good odds for a cold application. Apply soon.",
  3: "Possible. Expect silence unless you get a warm intro.",
  2: "Long shot.",
  1: "Very unlikely.",
};

/** The reply meaning for a job a requirement rules out, in place of "Good odds... Apply soon." */
export const BLOCKED_MEANING = "The reply estimate is high, but a requirement on the posting rules it out for now.";
/** The reply meaning for a listing that looks fake (Check a job only): no claim about a reply at all. */
export const GHOST_MEANING = "This listing may not be a real opening, so the reply estimate does not mean much.";

export const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

function daysOld(iso: string, now: Date): number {
  return Math.floor((now.getTime() - Date.parse(iso)) / 86_400_000);
}

export function scoreListing(l: Listing, ctx: ScoreContext): Scored {
  const key = jobKey({ company: l.company, title: l.title, url: l.url });
  const company = norm(l.company);
  const alreadyApplied = ctx.trackedKeys.has(key) || (company !== "" && ctx.applied.has(company));
  const closedUnapplied = !alreadyApplied && (ctx.closedKeys?.has(key) ?? false);
  const reasons: string[] = [];
  const raise: string[] = [];
  let pts = 0;

  if (/\b(lead|manager|head|founding)\b/i.test(l.title)) {
    pts -= 1;
    reasons.push("Lead or manager title: screens look for years in role, and your UX title is recent.");
  } else if (/\b(senior|sr\.?)\b/i.test(l.title)) {
    reasons.push("Senior title: screens match on years in the field, which your resume does not show yet.");
  } else {
    pts += 1;
    reasons.push("No senior title, so the years-in-role screen is less likely to cut you.");
  }

  const age = daysOld(l.emailDate, ctx.now);
  if (age <= 7) {
    pts += 1;
    reasons.push(`Listed ${Math.max(age, 0)} day${age === 1 ? "" : "s"} ago; early applications get seen.`);
  } else if (age > 14) {
    pts -= 1;
    reasons.push(`Listed ${age} days ago; it may be filled or buried.`);
    raise.push("Apply only if the posting is still open and recent.");
  } else {
    raise.push("Apply within a few days of a listing appearing.");
  }

  if (/new\s*york|nyc|manhattan|brooklyn/i.test(l.location)) {
    pts += 1;
    reasons.push("New York based, so fewer applicants than a remote role.");
  } else {
    reasons.push("Remote: these get the largest applicant pools. No real applicant counts are available.");
  }

  // Same health pattern as the fit score: the company or title, or the posting text when it could be read.
  const text = ctx.postings.get(l.url) ?? null;
  if (healthCount(`${l.company} ${l.title}`) > 0 || (text !== null && healthCount(text) >= HEALTH_POSTING_MIN)) {
    pts += 1;
    reasons.push("Health setting, where your MSK and Epic experience reads as relevant.");
  }

  const yearsRead = yearsFor(l, text);
  const asked = yearsRead?.years ?? null;
  const years = asked ?? 0;
  if (years >= 8) {
    pts -= 2;
    reasons.push(`Asks for ${years} years of experience.`);
  } else if (years >= 5) {
    pts -= 1;
    reasons.push(`Asks for ${years} years of experience.`);
  } else if (years >= 3) {
    pts -= 1;
    reasons.push(`Asks for ${yearsPhrase(years, yearsRead?.orMore ?? false)}, and screens often filter on it.`);
  }

  const fit = fitFor(l, text);
  if (fit.score >= 4) {
    pts += 1;
    reasons.push("Your background fits what the role asks for, which helps a screen.");
  } else if (fit.score <= 2) {
    pts -= 1;
    reasons.push("Your background fits the role only thinly, which a screen will notice.");
  }

  const warmth = ctx.warm.get(company);
  if (warmth === "referred") {
    pts += 2;
    reasons.push("You have a referral here.");
  } else if (warmth === "contact") {
    pts += 1;
    reasons.push("You know someone here.");
  } else {
    raise.push(`A referral or a named contact at ${l.company || "the company"} would raise this the most.`);
  }

  const cap = warmth ? 5 : 4;
  const score = Math.min(cap, Math.max(1, pts));
  const b = blockersOf({ yearsAsked: asked, employment: l.employment, text: ctx.fullPosting ? text : null });
  const blocked = b.years || b.interim || b.ghost;
  const blockReason = b.years
    ? `Asks for ${yearsPhrase(asked ?? 0, yearsRead?.orMore ?? false)} in the field, which your resume does not show.`
    : b.interim
      ? "Contract or part-time, and you need a full-time role."
      : b.ghost
        ? "Several signs the listing may not be a real opening."
        : null;
  const next = decide({ fit: fit.score, reply: score, alreadyApplied, warm: Boolean(warmth), yearsAsked: asked, blocked });
  return {
    ...l,
    score,
    // A blocked job is never described as a good cold bet.
    meaning: b.ghost ? GHOST_MEANING : blocked && score >= 4 ? BLOCKED_MEANING : MEANING[score],
    fit: fit.score,
    fitMeaning: FIT_MEANING[fit.score],
    fitReasons: fit.reasons,
    fitBasis: fit.basis,
    reasons,
    raise: score >= 4 ? [] : raise,
    next,
    alreadyApplied,
    closedUnapplied,
    yearsAsked: asked,
    yearsOrMore: yearsRead?.orMore ?? false,
    blocked,
    blockReason,
  };
}

/**
 * The one line shown on a job row: the concrete step that would help most, taken from what scoreListing
 * already worked out (the referral line first, then the next way to raise it). When the odds are already
 * good there is nothing to raise, so it is the plain meaning of the score. The full reasoning stays under
 * "Why these scores".
 */
export function adviceLine(s: Pick<Scored, "raise" | "meaning" | "blockReason">): string {
  if (s.blockReason) return s.blockReason;
  return s.raise.find((r) => r.startsWith("A referral or a named contact")) ?? s.raise[0] ?? s.meaning;
}

/**
 * Best first: chance of a reply, then how well her background fits, then
 * newest. Full-time roles are the priority; contract and part-time listings
 * come back separately as interim options. Jobs already in the pipeline or at a
 * company you applied to are set apart.
 */
export function rankListings(
  listings: Listing[],
  ctx: ScoreContext,
): { best: Scored[]; fallback: boolean; skipped: number; interim: Scored[]; all: Scored[]; nearest: Scored[]; blocked: Scored[] } {
  const all = listings.map((l) => scoreListing(l, ctx));
  const open = all.filter((s) => !s.alreadyApplied && !s.closedUnapplied);
  const order = (a: Scored, b: Scored) => b.score - a.score || b.fit - a.fit || b.emailDate.localeCompare(a.emailDate);
  const full = open.filter((s) => s.employment === "full-time");
  const interim = open.filter((s) => s.employment === "interim").toSorted(order).slice(0, 5);
  const skipped = all.length - open.length;
  // A blocked job never counts as a best match. Full-time ones scoring 2+ get their own group, with the reason,
  // in both branches, so they never vanish.
  const blocked = full.filter((s) => s.blocked && s.score >= 2).toSorted(order);
  const clear = full.filter((s) => !s.blocked);
  const top = clear.filter((s) => s.score >= 4).toSorted(order);
  // When few jobs reach 4, show the next best by reply chance then fit so the list is not nearly empty.
  const nearest = clear
    .filter((s) => s.score < 4 && s.score >= 2)
    .toSorted(order)
    .slice(0, Math.max(0, 8 - top.length));
  if (top.length) return { best: top, fallback: false, skipped, interim, all, nearest, blocked };
  return { best: clear.filter((s) => s.score === 3).toSorted(order).slice(0, 10), fallback: true, skipped, interim, all, nearest: [], blocked };
}
