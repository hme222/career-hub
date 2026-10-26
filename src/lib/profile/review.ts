import { type Profile } from "./schema";

/**
 * Recruiter-lens review of the profile. Advice only: findings name fields and
 * never quote values. The rules come from src/content/recruiter-checklist.md.
 */

export type Finding = { field: string; severity: "fix" | "consider"; message: string };

const JOKE_WORDS = /(cutie|sexy|baby|hottie|party|420|xxx|gamer|princess|ninja)/i;

function badCasing(name: string): boolean {
  const t = name.trim();
  if (!t) return false;
  return t === t.toLowerCase() || (t.length > 1 && t === t.toUpperCase());
}

function phoneParses(phone: string): boolean {
  const digits = phone.replace(/\D/g, "");
  return digits.length === 10 || (digits.length === 11 && digits.startsWith("1"));
}

export function reviewProfile(p: Profile): Finding[] {
  const out: Finding[] = [];
  const id = p.identity;

  for (const [field, url] of [["identity.linkedinUrl", id.linkedinUrl], ["identity.portfolioUrl", id.portfolioUrl]] as const) {
    if (!url.trim()) out.push({ field, severity: "consider", message: "No link set. Recruiters look for LinkedIn and a portfolio link first." });
    else if (!url.startsWith("https://")) out.push({ field, severity: "fix", message: "Link is not an https URL; forms and applicant systems may reject or distrust it." });
  }
  if (!phoneParses(id.phone)) out.push({ field: "identity.phone", severity: "fix", message: "Phone number does not parse as a 10-digit US number." });

  const local = id.email.split("@")[0] ?? "";
  if ((local.match(/\d/g) ?? []).length >= 4 || JOKE_WORDS.test(local)) {
    out.push({ field: "identity.email", severity: "consider", message: "Email address reads as casual; a name-based address looks more professional to a recruiter." });
  }
  if (badCasing(id.firstName)) out.push({ field: "identity.firstName", severity: "fix", message: "First name casing is inconsistent (all lower or all upper case)." });
  if (badCasing(id.lastName)) out.push({ field: "identity.lastName", severity: "fix", message: "Last name casing is inconsistent (all lower or all upper case)." });

  const headline = id.headline?.trim();
  if (!headline) {
    out.push({ field: "identity.headline", severity: "consider", message: "No headline set. A recruiter reads the headline first; it should name the role you want." });
  } else {
    const newest = p.experience[0]?.title.toLowerCase();
    if (newest && !headline.toLowerCase().includes(newest)) {
      out.push({
        field: "identity.headline",
        severity: "consider",
        message: "Your most recent job title does not appear in the headline. If that gap is intentional, the summary should bridge it in one line.",
      });
    }
  }
  return out;
}
