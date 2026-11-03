import { FIELD_TIERS, flattenProfile, type FieldKey, type Profile, type Tier } from "./schema";

/**
 * Conservative form-field matching: exact normalized labels plus a few
 * contains-rules. No fuzzy matching. Anything unclear stays unmatched so the
 * agent asks; a blank beats a wrong fill.
 */

export type Unmatched = {
  label: string;
  reason: "unknown" | "ambiguous" | "missing-value" | "ask-owner" | "refuse";
};
export type Matched = { label: string; key: FieldKey; tier: Tier; value: string };

const MAX_LABEL = 300;
const MAX_REPORTED_LABEL = 200;

export function normalizeLabel(label: string): string {
  return label
    .toLowerCase()
    .replace(/\((required|optional)\)/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const EXACT: Record<string, FieldKey> = {
  "first name": "firstName", "given name": "firstName", "first": "firstName",
  "last name": "lastName", "family name": "lastName", "surname": "lastName",
  "name": "fullName", "full name": "fullName", "legal name": "fullName", "full legal name": "fullName",
  "email": "email", "email address": "email", "e mail": "email", "e mail address": "email",
  "phone": "phone", "phone number": "phone", "telephone": "phone", "mobile": "phone",
  "mobile phone": "phone", "mobile number": "phone", "cell phone": "phone", "home phone": "phone", "work phone": "phone",
  "city": "city", "current city": "city",
  "linkedin": "linkedinUrl", "linkedin url": "linkedinUrl", "linkedin profile": "linkedinUrl", "linkedin profile url": "linkedinUrl",
  "website": "portfolioUrl", "portfolio": "portfolioUrl", "portfolio url": "portfolioUrl",
  "personal website": "portfolioUrl", "portfolio website": "portfolioUrl", "portfolio link": "portfolioUrl",
  "school": "school", "school name": "school", "university": "school", "college": "school", "institution": "school",
  "degree": "degree", "degree type": "degree",
  "field of study": "fieldOfStudy", "major": "fieldOfStudy", "discipline": "fieldOfStudy",
  "current title": "currentTitle", "job title": "currentTitle", "current job title": "currentTitle",
  "current company": "currentEmployer", "current employer": "currentEmployer", "employer": "currentEmployer",
  "address": "streetAddress", "street address": "streetAddress", "address line 1": "streetAddress", "address 1": "streetAddress",
  "zip": "postalCode", "zip code": "postalCode", "postal code": "postalCode", "postcode": "postalCode",
  "graduation date": "graduationDate",
  "work authorization": "workAuthorization",
  "salary expectation": "salaryExpectation", "expected salary": "salaryExpectation",
  "desired salary": "salaryExpectation", "salary requirements": "salaryExpectation",
  "earliest start date": "startDate", "available start date": "startDate",
  "notice period": "noticePeriod", "notice": "noticePeriod", "current notice period": "noticePeriod",
};

/** Labels that compete for the same slot; two from one group on one form make both ambiguous. */
const GROUPS: string[][] = [
  ["name", "legal name", "full legal name", "preferred name"],
  ["phone", "mobile", "mobile phone", "cell phone", "home phone", "work phone"],
];

const REFUSE =
  /\b(ssn|social security|bank|routing|account number|credit card|debit card|card number|password|passcode|passport|driver s license|drivers license|tax id|national id|government id|one time code|otp)\b/;
const ASK_OWNER =
  /\b(veteran|gender|sex|race|racial|ethnic|ethnicity|hispanic|latino|disability|disabled|pronouns?|sexual orientation|transgender|lgbtq|date of birth|birth date|dob)\b/;

function containsRule(norm: string): FieldKey | undefined {
  if (norm.includes("sponsorship")) return "needsSponsorship";
  if (norm.includes("authorized to work") || norm.includes("authorised to work")) return "workAuthorization";
  if (["salary expectation", "expected salary", "desired salary", "salary requirement", "desired pay", "compensation expectation"].some((t) => norm.includes(t))) {
    return "salaryExpectation";
  }
  if (norm.includes("earliest") && norm.includes("start")) return "startDate";
  if (norm.includes("notice period")) return "noticePeriod";
  return undefined;
}

type Class = { kind: "refuse" } | { kind: "ask-owner" } | { kind: "key"; key: FieldKey } | { kind: "unknown" };

function classify(raw: string, norm: string): Class {
  if (!norm || raw.length > MAX_LABEL) return { kind: "unknown" };
  if (REFUSE.test(norm)) return { kind: "refuse" };
  if (ASK_OWNER.test(norm)) return { kind: "ask-owner" };
  const key = EXACT[norm] ?? containsRule(norm);
  return key ? { kind: "key", key } : { kind: "unknown" };
}

export function matchFields(
  labels: string[],
  profile: Profile,
): { matched: Matched[]; unmatched: Unmatched[] } {
  const flat = flattenProfile(profile);
  const norms = labels.map((l) => normalizeLabel(l.length > MAX_LABEL ? "" : l));
  const seen = new Map<string, number>();
  for (const n of norms) if (n) seen.set(n, (seen.get(n) ?? 0) + 1);

  const present = new Set(norms);
  const inConflict = (norm: string): boolean =>
    GROUPS.some((g) => g.includes(norm) && g.filter((x) => present.has(x)).length >= 2);

  const matched: Matched[] = [];
  const unmatched: Unmatched[] = [];
  labels.forEach((raw, i) => {
    const norm = norms[i];
    const shown = raw.slice(0, MAX_REPORTED_LABEL);
    const c = classify(raw, norm);
    if (c.kind === "refuse") return void unmatched.push({ label: shown, reason: "refuse" });
    if (c.kind === "ask-owner") return void unmatched.push({ label: shown, reason: "ask-owner" });
    if (c.kind === "unknown") return void unmatched.push({ label: shown, reason: "unknown" });
    if ((seen.get(norm) ?? 0) > 1 || inConflict(norm)) {
      return void unmatched.push({ label: shown, reason: "ambiguous" });
    }
    const value = flat[c.key];
    if (!value) return void unmatched.push({ label: shown, reason: "missing-value" });
    matched.push({ label: raw, key: c.key, tier: FIELD_TIERS[c.key], value });
  });
  return { matched, unmatched };
}

/**
 * Knockout questions: answers an applicant tracking system may use to screen an
 * application out automatically. Flagged so the owner confirms each answer is
 * accurate; the flag never changes what gets filled.
 */
const KNOCKOUT_KEYS: readonly FieldKey[] = ["workAuthorization", "needsSponsorship", "salaryExpectation", "startDate", "noticePeriod"];
const KNOCKOUT_PHRASES =
  /\b(relocat\w*|security clearance|clearance|years of experience|years experience|on ?site|in office|commut\w*|background check|legally|eligible to work|willing to travel|at least 18)\b/;

export function knockoutLabels(labels: string[]): string[] {
  return labels
    .filter((raw) => {
      const norm = normalizeLabel(raw.length > MAX_LABEL ? "" : raw);
      if (!norm) return false;
      const c = classify(raw, norm);
      return (c.kind === "key" && KNOCKOUT_KEYS.includes(c.key)) || KNOCKOUT_PHRASES.test(norm);
    })
    .map((l) => l.slice(0, MAX_REPORTED_LABEL));
}
