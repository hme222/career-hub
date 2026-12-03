import { isPostingExpired } from "@/lib/jobs/constants";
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

export const BOARD_SOURCE = "UX Jobs board";
const decodeEntities = (t: string) => t.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'");

/** A place in the same hashtag form the newsletter uses, so one location check serves every source. */
function boardLocation(city: string, country: string, remote: boolean, workplace: string): string {
  if (/new\s*york/i.test(city)) return "#NewYorkCity, NY";
  if (remote || /remote/i.test(workplace)) return country === "US" || country === "" ? "#remote #US" : `#remote ${country}`;
  return `#${city.replace(/\s+/g, "")}${country ? `, ${country}` : ""}`;
}

/**
 * Role cards on a UX Jobs board page (a location or topic page). Each card
 * carries data-* facts and the employer's own apply link. Text is a stranger's
 * writing: it is entity-decoded, run through the same filters and posting guard
 * as every other source, and never followed as instructions.
 */
export function parseBoardCards(html: string): Parsed {
  const listings: Listing[] = [];
  const state = { suspicious: 0 };
  for (const m of html.matchAll(/<article class="card"([^>]*)>([\s\S]*?)<\/article>/g)) {
    const attr = (k: string) => decodeEntities(m[1].match(new RegExp(`data-${k}="([^"]*)"`))?.[1] ?? "");
    const url = decodeEntities(m[2].match(/class="card-link" href="(https:\/\/[^"]+)"/)?.[1] ?? "");
    const heading = decodeEntities((m[2].match(/<h2 class="card-title">([\s\S]*?)<\/h2>/)?.[1] ?? "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    const cut = heading.lastIndexOf(" - ");
    const published = Number(attr("published"));
    if (!url || cut < 1 || !Number.isFinite(published) || published <= 0) continue;
    accept(listings, state, {
      title: heading.slice(0, cut).trim(),
      company: heading.slice(cut + 3).trim(),
      location: boardLocation(attr("city"), attr("country"), attr("remote") === "1", attr("workplace")),
      url,
      source: BOARD_SOURCE,
      emailDate: new Date(published).toISOString(),
      type: attr("type"),
    });
  }
  return { listings, suspicious: state.suspicious };
}

/** The board's documented partner feed (JSON): one entry per role, with the role's own board page as its link. */
export function parseBoardFeed(json: unknown): Parsed {
  const listings: Listing[] = [];
  const state = { suspicious: 0 };
  const items = (json && typeof json === "object" ? (json as { jobs?: unknown; items?: unknown; roles?: unknown }) : {});
  const rows = [items.jobs, items.items, items.roles, Array.isArray(json) ? json : null].find(Array.isArray) as unknown[] | undefined;
  for (const r of rows ?? []) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const str = (k: string) => (typeof o[k] === "string" ? (o[k] as string) : "");
    const url = str("url");
    const when = Date.parse(str("posted_at"));
    if (!/^https:\/\//.test(url) || !str("title") || Number.isNaN(when)) continue;
    accept(listings, state, {
      title: str("title"),
      company: str("company"),
      location: boardLocation(str("location"), str("country"), o.remote === true || str("remote") === "true", str("workplace")),
      url,
      source: BOARD_SOURCE,
      emailDate: new Date(when).toISOString(),
      pay: str("salary") || undefined,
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

/** Job boards and aggregators: a link to one of these is not the original posting. */
const AGGREGATOR_HOST = /(^|\.)(uxjobs\.io|uxjobs\.pro|linkedin\.com|indeed\.com|glassdoor\.com|ziprecruiter\.com|builtin\.com|wellfound\.com|angel\.co|otta\.com|welcometothejungle\.com|monster\.com|simplyhired\.com|dribbble\.com|remoteok\.com|weworkremotely\.com|flexjobs\.com|jooble\.org|talent\.com|jobright\.ai|careerbuilder\.com)$/i;

export function isAggregatorUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol !== "https:" || AGGREGATOR_HOST.test(u.hostname);
  } catch {
    return true;
  }
}

/**
 * The employer's own posting link on a UX Jobs role page: the page's "Apply"
 * button points at the original posting. Returns null when there is none, or
 * when it points at another board.
 */
export function originalLinkFromBoardPage(html: string): string | null {
  for (const m of html.matchAll(/<a\b([^>]*)>/gi)) {
    const attrs = m[1];
    if (!/class="[^"]*\bapply\b[^"]*"/i.test(attrs)) continue;
    const href = decodeEntities(attrs.match(/href="([^"]+)"/i)?.[1] ?? "");
    if (href && !isAggregatorUrl(href)) return href;
  }
  return null;
}

/**
 * Drops listings whose date is more than 30 days before `today`. For the board, `emailDate` is the posting date.
 * For an alert or newsletter it is the day the email arrived, which is never earlier than the posting, so a listing
 * dropped here was certainly posted more than 30 days ago. A listing with no readable date is kept.
 */
export function freshListings(listings: Listing[], today: string): Listing[] {
  return listings.filter((l) => !isPostingExpired(l.emailDate, today));
}
