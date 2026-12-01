import { listingCheck } from "@/lib/fit/listing";
import { FIT_MEANING, skillMatches, yearsPhrase } from "./fit";
import { roleFamily, type Listing } from "./parse";
import { DECISION_LINE, type Decision } from "./decide";
import { scoreListing, type ScoreContext, type Scored } from "./score";

/**
 * "Is this job worth applying to?" for one posting the owner pastes in. The same
 * two scores as the dashboard (chance of a reply, how well her background fits)
 * plus the checks a recruiter would make first: years asked, place, work type,
 * pay, travel, clearance, and whether the listing looks real. Rules, not a
 * model; everything it says can be traced to a line in the posting or her resume.
 */

/** The shared dashboard vocabulary (decide.ts), so a job gets the same call in both places. */
export type Verdict = Decision;
export type Status = "ok" | "watch" | "block" | "info";

export type Assessment = {
  /** The day this was checked (YYYY-MM-DD). */
  checkedOn: string;
  title: string;
  company: string;
  verdict: Verdict;
  headline: string;
  reply: { score: number; meaning: string; reasons: string[]; raise: string[] };
  fit: { score: number; meaning: string; reasons: string[] };
  knockouts: { item: string; posting: string; status: Status; note: string }[];
  matched: string[];
  gaps: string[];
  listing: { verdict: string; signals: string[] };
  alreadyTracked: boolean;
  notTargetRole: boolean;
  nextSteps: string[];
};

const NYC = /\b(new york( city)?|nyc|manhattan|brooklyn|queens)\b/i;
const REMOTE = /\bremote\b/i;

/** A salary range such as "$120,000 - $160,000" or "$90K to $110K", or null if the text has none that looks like pay. */
export function payRange(text: string): string | null {
  const m = text.match(/\$\s?(\d{2,3}(?:,\d{3})?)\s?([kK])?\s*(?:-|–|—|to)\s*\$?\s?(\d{2,3}(?:,\d{3})?)\s?([kK])?/);
  if (!m) return null;
  const val = (n: string, k?: string) => Number(n.replace(/,/g, "")) * (k ? 1000 : 1);
  const lo = val(m[1], m[2] ?? m[4]);
  const hi = val(m[3], m[4] ?? m[2]);
  return lo >= 20_000 && hi >= lo && hi <= 900_000 ? `$${lo.toLocaleString("en-US")} to $${hi.toLocaleString("en-US")}` : null;
}

function placeOf(text: string): { label: string; status: Status; note: string; listingLocation: string } {
  const nyc = NYC.test(text);
  const remote = REMOTE.test(text);
  const hybrid = /\bhybrid\b/i.test(text);
  const inOffice = text.match(/(\d)\s*(?:days?|x)\s*(?:a|per)?\s*(?:week)?\s*(?:in|at)?\s*(?:the )?(?:office|in[- ]person)/i)?.[1];
  if (nyc && !remote) {
    return {
      label: `New York${hybrid ? ", hybrid" : ""}${inOffice ? `, ${inOffice} days in the office` : ""}`,
      status: "ok",
      note: "You live in New York.",
      listingLocation: "#NewYorkCity, NY",
    };
  }
  if (remote && /united states|\bus\b|u\.s\./i.test(text)) {
    return { label: "Remote, United States", status: "ok", note: "Remote roles draw the largest applicant pools.", listingLocation: "#remote #US" };
  }
  if (remote) return { label: "Remote (region not stated)", status: "watch", note: "Check that remote includes New York and the United States.", listingLocation: "#remote #US" };
  if (nyc) return { label: "New York or elsewhere", status: "watch", note: "Check the office location.", listingLocation: "#NewYorkCity, NY" };
  return { label: "Not stated", status: "watch", note: "Find the location on the posting before you apply.", listingLocation: "" };
}

function employmentOf(title: string, text: string): "full-time" | "interim" {
  const head = text.slice(0, 600);
  const interim = /\b(contract(or)?|part[- ]time|freelance|temporary|seasonal|fixed[- ]term)\b/i.test(`${title} ${head}`);
  return interim && !/\bfull[- ]time\b/i.test(head) ? "interim" : "full-time";
}

export function assessPosting(
  input: { title: string; company: string; text: string; url?: string },
  ctx: ScoreContext,
  today: string,
): Assessment {
  const { title, company, text } = input;
  const family = roleFamily(title);
  const place = placeOf(text);
  const employment = employmentOf(title, text);
  const key = input.url ?? `pasted:${title}:${company}`;
  const listing: Listing = {
    title,
    company,
    location: place.listingLocation,
    url: key,
    source: "Pasted posting",
    emailDate: `${today}T00:00:00.000Z`,
    family: family ?? "Digital Product Designer",
    employment,
  };
  const scored: Scored = scoreListing(listing, { ...ctx, postings: new Map([[key, text]]), fullPosting: true });
  // Same years figure and blockers as the dashboard: both come from scoreListing.
  const years = scored.yearsAsked;
  const pay = payRange(text);
  const travel = text.match(/(\d{2,3})\s?%\s*(?:of the time\s*)?travel/i)?.[1];
  const clearance = /\b(security clearance|u\.?s\.? citizen(ship)?|public trust)\b/i.test(text);
  const { has, lacks } = skillMatches(text);
  const ghost = listingCheck({ description: text });

  const knockouts: Assessment["knockouts"] = [
    {
      item: "Years of experience",
      posting: years === null ? "Not stated" : yearsPhrase(years, scored.yearsOrMore),
      status: years === null ? "info" : years >= 5 ? "block" : years >= 3 ? "watch" : "ok",
      note:
        years === null
          ? "No years figure found in the text."
          : years >= 5
            ? "Your resume does not show this many years in the field."
            : years >= 3
              ? "Your UX work is projects and a study, not a titled role. Say so plainly."
              : "Within reach, and independent work usually counts.",
    },
    { item: "Place", posting: place.label, status: place.status, note: place.note },
    {
      item: "Work type",
      posting: employment === "interim" ? "Contract or part-time" : "Full time",
      status: employment === "interim" ? "block" : "ok",
      note: employment === "interim" ? "You need a full-time role. Treat this as a stopgap only." : "Matches what you need.",
    },
    {
      item: "Pay",
      posting: pay ?? "Not stated",
      status: pay ? "ok" : "watch",
      note: pay ? "Compare it with your target before you apply." : "No range in the text. Ask at the first screen, and check the posting page.",
    },
  ];
  if (travel) {
    knockouts.push({
      item: "Travel",
      posting: `${travel}% travel`,
      status: Number(travel) >= 25 ? "watch" : "ok",
      note: Number(travel) >= 25 ? "Heavy travel. Decide if that works for you." : "Light travel.",
    });
  }
  if (clearance) knockouts.push({ item: "Clearance or citizenship", posting: "Mentioned", status: "watch", note: "Read the exact requirement on the posting." });

  const notTargetRole = family === null;
  const stopped = scored.blocked;
  // The dashboard's own call for this job, so the two never disagree.
  const verdict: Verdict = scored.next;

  // A listing that looks fake never gets positive wording, whatever the scores say.
  const ghosted = ghost.verdict === "skip";
  const headline =
    ghosted && verdict !== "Already applied"
      ? verdict === "Skip"
        ? "Probably skip. The listing shows several signs it may not be a real opening."
        : "The listing shows several signs it may not be a real opening. Before you spend time on it, ask someone there whether the role is open."
      : stopped && verdict === "Skip"
        ? "Probably skip. One requirement rules it out for now."
        : stopped && verdict === "Reach out first"
          ? "Your background fits, but one requirement on the posting may rule it out. Ask someone there before you spend time on it."
          : DECISION_LINE[verdict];

  const nextSteps: string[] =
    verdict === "Already applied"
      ? ["Check this job's stage on the dashboard before applying again."]
      : verdict === "Skip"
      ? ["Skip it, unless you can get a referral from someone who works there.", ...(lacks.length ? [`If you want it anyway, the gap to close is ${lacks[0]}.`] : [])]
      : [
          ...(verdict === "Reach out first" || verdict === "Find a contact first"
            ? [`Look for someone you know at ${company || "the company"} before you apply. A referral is what moves this from a long shot to a real chance.`]
            : []),
          has.length ? `Mirror their wording where it is true for you: ${has.slice(0, 5).join(", ")}.` : "Check the posting wording against your resume before you send it.",
          "Open the posting on the employer's own site and confirm it is still open.",
          "Apply within a few days of the posting going up. Early applications get seen.",
        ];

  // A pasted posting has no listing date, so the "listed N days ago" line would be a guess.
  const replyReasons = scored.reasons.map((r) => (r.startsWith("Listed ") ? "The posting date is unknown. Check it on the posting: applications in the first few days get seen." : r));

  return {
    checkedOn: today,
    title,
    company,
    verdict,
    headline,
    reply: { score: scored.score, meaning: scored.meaning, reasons: replyReasons, raise: scored.raise },
    fit: { score: scored.fit, meaning: FIT_MEANING[scored.fit], reasons: scored.fitReasons },
    knockouts,
    matched: has,
    gaps: [...(years !== null && years >= 3 ? [`${yearsPhrase(years, scored.yearsOrMore)} in the field, which your resume does not show`] : []), ...lacks],
    listing: { verdict: ghost.verdict, signals: ghost.signals },
    alreadyTracked: scored.alreadyApplied || scored.closedUnapplied,
    notTargetRole,
    nextSteps,
  };
}
