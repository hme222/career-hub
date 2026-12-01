/**
 * The one apply/skip rule, used by the dashboard and by Check a job so they never disagree.
 * It weighs both scores: how well her background fits (1 to 5) and the chance a cold application gets a
 * reply (1 to 5). A good fit is never a skip: a low reply chance only means the way in is a person.
 *
 * In order:
 * 1. Already applied (this job, or an application at this company) gets its own label.
 * 2. A blocker on the posting (or a listing that looks fake) is a skip, unless the fit is 4 or more:
 *    then the step is to ask someone there before spending time on it.
 * 3. Both scores 2 or lower: skip.
 * 4. A contact or referral at the company: reach out first.
 * 5. Reply 4 or more: apply now.
 * 6. Fit 4 or more and the posting asks for 2 years or fewer (a figure it states): apply now.
 * 7. Fit 4 or more otherwise: good fit, hard to reach cold, so find a contact first.
 * 8. Anything else: reach out first.
 */

import { listingCheck } from "@/lib/fit/listing";

/**
 * What can stop a job outright: 5 or more years asked, contract or part-time work, or a listing with several
 * signs it is not a real opening.
 *
 * Same inputs, same call: the dashboard and Check a job both reach decide() through scoreListing with these
 * blockers. The dashboard only lacks the fake-listing input: its posting text is one field fetched from the
 * job board, not the full posting (pay and team lines often sit elsewhere), so it passes `text: null` and the
 * fake-listing check runs only on Check a job, which has the whole posting. Years and contract work block on both.
 */
export function blockersOf(i: { yearsAsked: number | null; employment: "full-time" | "interim"; text: string | null }): {
  years: boolean;
  interim: boolean;
  ghost: boolean;
} {
  return {
    years: i.yearsAsked !== null && i.yearsAsked >= 5,
    interim: i.employment === "interim",
    ghost: i.text !== null && listingCheck({ description: i.text }).verdict === "skip",
  };
}

export const DECISIONS = ["Apply now", "Find a contact first", "Reach out first", "Skip", "Already applied"] as const;
export type Decision = (typeof DECISIONS)[number];

/** Scores at or above this are good; at or below LOW are low. Same thresholds Check a job has always used. */
export const HIGH = 4;
export const LOW = 2;

export const DECISION_LINE: Record<Decision, string> = {
  "Apply now": "Worth applying. Your background fits, and the odds are as good as a cold application gets.",
  "Find a contact first": "Good fit, hard to reach cold: find a contact first.",
  "Reach out first": "Possible, but a cold application is a long shot. Look for someone there before you apply.",
  Skip: "Probably skip. Both the fit and the chance of a reply are low.",
  "Already applied": "Already applied. Your pipeline or inbox shows an application to this job or at this company.",
};

export function decide(i: {
  fit: number;
  reply: number;
  alreadyApplied: boolean;
  /** A referral or a named contact at the company. */
  warm?: boolean;
  /** The years of experience the posting asks for, or null/undefined when it does not say. */
  yearsAsked?: number | null;
  /** A requirement that rules the job out for now, or a listing that looks fake. */
  blocked?: boolean;
}): Decision {
  if (i.alreadyApplied) return "Already applied";
  if (i.blocked) return i.fit >= HIGH ? "Reach out first" : "Skip";
  if (i.fit <= LOW && i.reply <= LOW) return "Skip";
  if (i.warm) return "Reach out first";
  if (i.reply >= HIGH) return "Apply now";
  if (i.fit >= HIGH) return i.yearsAsked != null && i.yearsAsked <= LOW ? "Apply now" : "Find a contact first";
  return "Reach out first";
}
