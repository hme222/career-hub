import { jobKey } from "@/lib/jobs/job-key";
import { guardPostingText } from "@/lib/security/posting-guard";

/**
 * Job listings from newsletters and alert emails (project 3, email first).
 * Everything here is untrusted text: hidden HTML is dropped before parsing,
 * every listing goes through the posting guard, and a flagged listing is
 * counted but never shown. Pure functions; the Gmail fetch lives in gmail.ts.
 */

export type RoleFamily = "UX Researcher" | "UX Engineer" | "Digital Product Designer";

export type Employment = "full-time" | "interim";

export type Listing = {
  title: string;
  company: string;
  location: string;
  url: string;
  source: string;
  emailDate: string;
  family: RoleFamily;
  /** Full-time is the priority; contract, part-time and seasonal are shown as interim options. */
  employment: Employment;
  pay?: string;
  yearsExperience?: string;
};

export type Parsed = { listings: Listing[]; suspicious: number };

const HIDDEN_STYLE = /(display:\s*none|visibility:\s*hidden|font-size:\s*0|opacity:\s*0|mso-hide:\s*all)/i;

/** Plain text with line breaks kept, minus comments and visually hidden elements. */
export function htmlToText(html: string): string {
  let h = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, "");
  h = h.replace(/<(\w+)\b[^>]*style="[^"]*"[^>]*>[\s\S]*?<\/\1>/gi, (m) => {
    const style = m.match(/style="([^"]*)"/i)?.[1] ?? "";
    return HIDDEN_STYLE.test(style) ? "" : m;
  });
  h = h.replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d|table)>/gi, "\n").replace(/<[^>]+>/g, " ");
  const decoded = h
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, x: string) => String.fromCodePoint(parseInt(x, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&nbsp;/g, " ");
  return decoded.replace(/[ \t ​͏­]+/g, " ").replace(/\n\s*\n+/g, "\n");
}

const TOO_SENIOR = /\b(director|vice president|vp|head of|chief|principal|staff|distinguished|interns?|internships?|apprentice\w*|new grad\w*)\b/i;

/** The owner needs a full-time role. Contract, part-time, seasonal and freelance listings are kept as "interim" options and ranked below full-time ones. */
const NOT_FULL_TIME = /\b(contract(or)?|part[- ]time|freelance|temporary|temp|seasonal|fixed[- ]term|per diem|consultant)\b/i;

export function roleFamily(title: string): RoleFamily | null {
  if (TOO_SENIOR.test(title)) return null;
  if (/\b(ux|ui|design|prototyp\w*|front[- ]?end)\s+(engineer|developer)\b|\bdesign technologist\b|\bexperience engineer\b/i.test(title)) return "UX Engineer";
  if (/\b(ux|user experience|user|design|product|usability)\s+research(er)?\b|\bresearcher\b.*\b(ux|user|design|product)\b/i.test(title)) return "UX Researcher";
  if (/\b(ux|ui|user experience|product|interaction|service|digital|content)\b.{0,24}\bdesign(er)?\b/i.test(title)) return "Digital Product Designer";
  return null;
}

/** New York City, or remote with a United States scope. */
export function locationOk(location: string): boolean {
  if (/new\s*york|nyc|manhattan|brooklyn/i.test(location)) return true;
  return /remote/i.test(location) && /united states|everywhere|(^|[^a-z])us([^a-z]|$)/i.test(location);
}

function accept(
  out: Listing[],
  state: { suspicious: number },
  raw: Omit<Listing, "family" | "employment"> & { type?: string },
): void {
  const family = roleFamily(raw.title);
  if (!family || !locationOk(raw.location)) return;
  const verdict = guardPostingText(`${raw.title}\n${raw.company}\n${raw.location}`);
  if (verdict.flagged) {
    state.suspicious++;
    return;
  }
  const { type, ...rest } = raw;
  const employment: Employment = NOT_FULL_TIME.test(raw.title) || (type !== undefined && type !== "" && !/full/i.test(type)) ? "interim" : "full-time";
  out.push({ ...rest, family, employment });
}

/** "UX Jobs Weekly": location hashtag lines, then "Title - Company", then the raw job URL. */
export function parseUxJobsWeekly(html: string, emailDate: string): Parsed {
  const lines = htmlToText(html).split("\n").map((l) => l.trim()).filter(Boolean);
  const listings: Listing[] = [];
  const state = { suspicious: 0 };
  let location = "";
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith("#")) {
      location = lines[i];
      continue;
    }
    const url = lines[i + 1]?.match(/^https?:\/\/\S+$/)?.[0];
    if (!url || /^https?:\/\//.test(lines[i])) continue;
    const cut = lines[i].lastIndexOf(" - ");
    if (cut < 1) continue;
    accept(listings, state, {
      title: lines[i].slice(0, cut).trim(),
      company: lines[i].slice(cut + 3).trim(),
      location,
      url,
      source: "UX Jobs Weekly",
      emailDate,
    });
    i++;
  }
  return { listings, suspicious: state.suspicious };
}

/** Wellfound "New jobs" email: title, "Company / size Employees", then "pay | location | years | type". */
export function parseWellfound(html: string, emailDate: string): Parsed {
  const links = [...html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)]
    .filter((m) => /^\s*learn more\s*$/i.test(m[2].replace(/<[^>]+>/g, " ")))
    .map((m) => m[1].replace(/&amp;/g, "&"));
  const lines = htmlToText(html).split("\n").map((l) => l.trim()).filter(Boolean);
  const listings: Listing[] = [];
  const state = { suspicious: 0 };
  let n = 0;
  for (let i = 1; i < lines.length - 1; i++) {
    const company = lines[i].match(/^(.+?) \/ [\d,+–-]+ Employees$/)?.[1];
    if (!company || !lines[i + 1].includes("|")) continue;
    const link = links[n++];
    const [pay, location, years, type] = lines[i + 1].split("|").map((p) => p.trim());
    if (!link) continue;
    accept(listings, state, {
      title: lines[i - 1],
      company,
      location: location ?? "",
      url: link,
      source: "Wellfound",
      emailDate,
      type,
      pay: pay || undefined,
      yearsExperience: years?.replace(/\s*of exp$/i, "").replace(/\s*years? of exp.*/i, "") || undefined,
    });
  }
  return { listings, suspicious: state.suspicious };
}

/** One entry per posting, newest email first. */
export function dedupeListings(listings: Listing[]): Listing[] {
  const seen = new Set<string>();
  return listings
    .toSorted((a, b) => b.emailDate.localeCompare(a.emailDate))
    .filter((l) => {
      const key = jobKey({ company: l.company, title: l.title, url: l.url });
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
