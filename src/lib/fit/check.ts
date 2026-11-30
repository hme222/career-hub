import { type Profile } from "@/lib/profile/schema";

/**
 * Light, explainable fit check: overlap between profile terms and the posting,
 * plus known skills the posting names that the profile lacks. Pure text
 * matching; the posting is treated as data and never executed or followed.
 */

export type FitJob = { title: string; company: string; description: string; contactName?: string };
export type Rating = "strong" | "partial" | "missing" | "unclear";
export type ScorecardRow = {
  category: "details" | "qualifications" | "skills" | "traits";
  requirement: "required" | "preferred";
  line: string;
  rating: Rating;
  /** Present when the profile has no proof for this line; the owner supplies it or leaves it, never invented. */
  gap?: string;
};
export type FitResult = {
  angle: string;
  strengths: string[];
  gaps: string[];
  wording: string[];
  /** The same hints as `wording`, structured: the posting's term and the profile terms (lowercased) that may name the same work. */
  rewordings: { posting: string; profile: string[] }[];
  scorecard: ScorecardRow[];
  referralPrompt: string;
};

const COMMON_TERMS = [
  "kubernetes", "terraform", "python", "java", "javascript", "typescript", "sql", "aws", "azure", "docker",
  "tableau", "sketch", "axure", "framer", "a/b testing", "prototyping", "agile", "scrum", "product management",
  "roadmap", "stakeholder", "design systems", "user research", "accessibility", "analytics", "machine learning",
  "swift", "kotlin", "react", "figma", "motion design", "front-end", "data analysis", "okrs",
  "service design", "journey mapping", "usability testing", "wireframing", "content design", "plain language",
  "information architecture", "interaction design", "wcag", "design thinking", "mixed methods",
];

/**
 * Posting wording and the profile wording that may describe the same work.
 * A hint only: the owner decides whether the work is truly the same before
 * using the posting's phrase. Never presented as a skill she has.
 */
const EQUIVALENTS: Record<string, string[]> = {
  "service design": ["service blueprints", "journey maps"],
  "journey mapping": ["journey maps"],
  "user research": ["interviews", "surveys", "usability testing"],
  "ux research": ["user research", "interviews", "usability testing"],
  "user testing": ["usability testing", "usertesting"],
  "usability testing": ["usertesting"],
  "design system": ["design systems"],
  "accessibility": ["wcag 2.2 aa", "voiceover"],
  "wcag": ["wcag 2.2 aa"],
  "human centered design": ["human-centered design"],
  "persona": ["personas"],
  "wireframing": ["figma"],
  "prototyping": ["figma"],
};

const MAX_SCAN = 200_000;
const MAX_SCORECARD_ROWS = 30;
const MAX_LINE = 160;

const DETAILS = /\b(authorized to work|work authorization|sponsorship|security clearance|clearance|relocat\w*|on-?site|in[- ]office|background check|willing to travel|must be located)\b/i;
const QUALIFICATIONS = /\b(degree|bachelor\w*|master\w*|mha|phd|certif\w*|licen[sc]e\w*|\d+\+?\s*years?)\b/i;
const SKILL_CUES = /\b(experience (with|in|using)|proficien\w*|knowledge of|familiar\w* with|expertise|skilled in)\b/i;
const TRAITS = /\b(self-starter|collaborat\w*|communicat\w*|curious|curiosity|detail[- ]oriented|ownership|team player|adaptab\w*|empath\w*|autonom\w*)\b/i;
const PREFERRED = /\b(preferred|nice to have|bonus|a plus|ideally|desirable)\b/i;

function has(haystack: string, term: string): boolean {
  const esc = term.toLowerCase().replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, "u").test(haystack);
}

/**
 * Splits the posting into lines, keeps the ones that read as requirements, and
 * rates each against the profile by text overlap only. "strong" = the profile
 * names a term the line names; "partial" = the profile names the same work in
 * other words; "missing" = a known term the profile lacks; "unclear" = the
 * profile cannot show it either way. A keyword is not evidence, so anything
 * below "strong" carries a gap marker instead of a claim.
 */
function buildScorecard(text: string, owned: Set<string>): ScorecardRow[] {
  const seen = new Set<string>();
  const rows: ScorecardRow[] = [];
  let preferredSection = false;
  for (const raw of text.split(/\r?\n|(?<=[.;])\s+(?=[A-Z•-])/)) {
    const line = raw.replace(/^[\s•\-*–]+/, "").trim();
    if (!line) continue;
    if (line.length < 60 && PREFERRED.test(line)) preferredSection = true;
    else if (line.length < 40 && /(requirements|qualifications|responsibilities)/i.test(line)) preferredSection = false;
    const category: ScorecardRow["category"] | undefined = DETAILS.test(line)
      ? "details"
      : QUALIFICATIONS.test(line)
        ? "qualifications"
        : COMMON_TERMS.some((t) => has(line.toLowerCase(), t)) || SKILL_CUES.test(line)
          ? "skills"
          : TRAITS.test(line)
            ? "traits"
            : undefined;
    if (!category) continue;
    const short = line.slice(0, MAX_LINE);
    if (seen.has(short)) continue;
    seen.add(short);

    const lower = line.toLowerCase();
    let rating: Rating = "unclear";
    if ([...owned].some((t) => has(lower, t))) rating = "strong";
    else if (Object.entries(EQUIVALENTS).some(([theirs, mine]) => has(lower, theirs) && mine.some((m) => owned.has(m)))) rating = "partial";
    else if (COMMON_TERMS.some((t) => has(lower, t) && !owned.has(t))) rating = "missing";

    rows.push({
      category,
      requirement: preferredSection || PREFERRED.test(line) ? "preferred" : "required",
      line: short,
      rating,
      ...(rating === "strong" ? {} : { gap: `[GAP: no proof in your profile for this. Add a real example, or leave it.]` }),
    });
    if (rows.length >= MAX_SCORECARD_ROWS) break;
  }
  return rows;
}

export function fitCheck(job: FitJob, profile: Profile): FitResult {
  const text = `${job.title}\n${job.description}`.slice(0, MAX_SCAN).toLowerCase();
  const referralPrompt = job.contactName
    ? `Message ${job.contactName} before applying: say why this role fits and ask whether they would refer you or point you to the hiring manager.`
    : `Before applying, look for someone you know at ${job.company} (LinkedIn connections, alumni, former colleagues) and ask for a referral or a 15-minute conversation.`;

  if (!job.description.trim()) {
    return {
      angle: "Paste the posting text first; without it there is nothing to match.",
      strengths: [],
      gaps: ["The posting has no text, so fit cannot be judged."],
      wording: [],
      rewordings: [],
      scorecard: [],
      referralPrompt,
    };
  }

  const owned = new Set([
    ...(profile.skills ?? []),
    ...profile.experience.map((e) => e.title),
  ].map((t) => t.toLowerCase()));

  const strengths = [...owned].filter((t) => has(text, t)).map((t) => `"${t}" appears in the posting and in your profile.`);
  const wording: string[] = [];
  const rewordings: FitResult["rewordings"] = [];
  const reworded = new Set<string>();
  for (const [theirs, mine] of Object.entries(EQUIVALENTS)) {
    if (!has(text, theirs) || owned.has(theirs)) continue;
    const have = mine.filter((m) => owned.has(m));
    if (!have.length) continue;
    reworded.add(theirs);
    rewordings.push({ posting: theirs, profile: have });
    wording.push(
      `The posting says "${theirs}"; your profile says ${have.map((m) => `"${m}"`).join(", ")}. If it is the same work, use their wording; if not, leave it.`,
    );
  }
  const gaps = COMMON_TERMS.filter((t) => has(text, t) && !owned.has(t) && !reworded.has(t)).map(
    (t) => `The posting mentions "${t}", which is not in your profile.`,
  );

  const lead = [...owned].filter((t) => has(text, t)).slice(0, 3);
  const angle = lead.length
    ? `Lead with ${lead.map((t) => `"${t}"`).join(", ")}: the posting asks for what you already have.`
    : "No direct term overlap; lead with transferable results and say plainly why this role.";
  return { angle, strengths, gaps, wording, rewordings, scorecard: buildScorecard(job.description.slice(0, MAX_SCAN), owned), referralPrompt };
}
