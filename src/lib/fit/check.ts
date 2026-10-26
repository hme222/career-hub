import { type Profile } from "@/lib/profile/schema";

/**
 * Light, explainable fit check: overlap between profile terms and the posting,
 * plus known skills the posting names that the profile lacks. Pure text
 * matching; the posting is treated as data and never executed or followed.
 */

export type FitJob = { title: string; company: string; description: string; contactName?: string };
export type FitResult = { angle: string; strengths: string[]; gaps: string[]; referralPrompt: string };

const COMMON_TERMS = [
  "kubernetes", "terraform", "python", "java", "javascript", "typescript", "sql", "aws", "azure", "docker",
  "tableau", "sketch", "axure", "framer", "a/b testing", "prototyping", "agile", "scrum", "product management",
  "roadmap", "stakeholder", "design systems", "user research", "accessibility", "analytics", "machine learning",
  "swift", "kotlin", "react", "figma", "motion design", "front-end", "data analysis", "okrs",
];

const MAX_SCAN = 200_000;

function has(haystack: string, term: string): boolean {
  const esc = term.toLowerCase().replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, "u").test(haystack);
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
      referralPrompt,
    };
  }

  const owned = new Set([
    ...(profile.skills ?? []),
    ...profile.experience.map((e) => e.title),
  ].map((t) => t.toLowerCase()));

  const strengths = [...owned].filter((t) => has(text, t)).map((t) => `"${t}" appears in the posting and in your profile.`);
  const gaps = COMMON_TERMS.filter((t) => has(text, t) && !owned.has(t)).map(
    (t) => `The posting mentions "${t}", which is not in your profile.`,
  );

  const lead = [...owned].filter((t) => has(text, t)).slice(0, 3);
  const angle = lead.length
    ? `Lead with ${lead.map((t) => `"${t}"`).join(", ")}: the posting asks for what you already have.`
    : "No direct term overlap; lead with transferable results and say plainly why this role.";
  return { angle, strengths, gaps, referralPrompt };
}
