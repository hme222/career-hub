import { isPostingExpired } from "@/lib/jobs/constants";
import { jobKey } from "@/lib/jobs/job-key";
import { guardPostingText } from "@/lib/security/posting-guard";

/**
 * Job listings from newsletters and alert emails (project 3, email first).
 * Everything here is untrusted text: hidden HTML is dropped before parsing,
 * every listing goes through the posting guard, and a flagged listing is
 * counted but never shown. Pure functions; the Gmail fetch lives in gmail.ts.
 */

/** The three target roles, plus "Bridge role": adjacent work (instructional design, training, enablement, research or design operations, clinical operations) that the owner's background fits. */
export type RoleFamily = "UX Researcher" | "UX Engineer" | "Digital Product Designer" | "Bridge role";
export const BRIDGE_FAMILY = "Bridge role" satisfies RoleFamily;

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
  /** Pay as text for display. For employer boards it is derived from payRange. */
  pay?: string;
  /** A stated range as numbers, for sorting and comparing. Only employer boards that publish one fill it. */
  payRange?: PayRange;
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

/**
 * "Staff" in these two forms is not a level above the owner's range: a role
 * hired at "Senior / Staff" takes seniors, and "Member of Design Staff" is one
 * employer's name for a designer.
 */
const STAFF_NOT_A_LEVEL = /\b(senior|sr\.?)\s*(\/|or|to|-|–)\s*staff\b|\bstaff\s*(\/|or)\s*(senior|sr\.?)(?![\w])|\bmember of (the )?[\w ]{0,30}?\bstaff\b/gi;
const BRIDGE = /\b(instructional|curriculum|learning( experience)?)\s+design(er)?\b|\btrain(er|ing)\s+(specialist|facilitator|coordinator|lead|manager|program manager)\b|\b(corporate|clinical|technical)\s+trainer\b|\blearning\s*(and|&)\s*development\b|\benablement\b|\b(research|design)\s+(operations|ops)\b|\bclinical\s+operations\b/i;

export function roleFamily(title: string): RoleFamily | null {
  if (TOO_SENIOR.test(title.replace(STAFF_NOT_A_LEVEL, "senior"))) return null;
  if (/\b(ux|ui|design|prototyp\w*|front[- ]?end)\s+(engineer|developer)\b|\bdesign technologist\b|\bexperience engineer\b/i.test(title)) return "UX Engineer";
  if (/\b(ux|user experience|user|design|product|usability)\s+research(er)?\b|\bresearcher\b.*\b(ux|user|design|product)\b/i.test(title)) return "UX Researcher";
  if (/\b(ux|ui|user experience|product|interaction|service|digital|content)\b.{0,24}\bdesign(er)?\b/i.test(title)) return "Digital Product Designer";
  if (BRIDGE.test(title)) return BRIDGE_FAMILY;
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

/** Roles read straight from an employer's own job board (see companies.ts). The date on these is the posting date the employer states. */
export const COMPANY_SOURCE = "Company careers page";
const BOARD_SLUG = /^[a-z0-9][a-z0-9_.-]{0,59}$/i;
const rowsOf = (json: unknown): Record<string, unknown>[] => {
  const jobs = json && typeof json === "object" ? (json as { jobs?: unknown }).jobs : null;
  return Array.isArray(jobs) ? jobs.filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === "object") : [];
};
const text = (v: unknown): string => (typeof v === "string" ? v : "");

/**
 * A Greenhouse board's public job list. The link is built from the board name
 * and the numeric job id, never taken from the response, and a role with no
 * stated first-published date is left out (an "updated" date is not a posting date).
 */
export function parseGreenhouseBoard(json: unknown, company: string, slug: string): Parsed {
  const listings: Listing[] = [];
  const state = { suspicious: 0 };
  if (!BOARD_SLUG.test(slug)) return { listings, suspicious: 0 };
  for (const o of rowsOf(json)) {
    const when = Date.parse(text(o.first_published));
    if (!Number.isSafeInteger(o.id) || (o.id as number) <= 0 || !text(o.title) || Number.isNaN(when)) continue;
    accept(listings, state, {
      title: text(o.title),
      company,
      location: text((o.location as { name?: unknown } | null)?.name),
      url: `https://job-boards.greenhouse.io/${slug}/jobs/${o.id as number}`,
      source: COMPANY_SOURCE,
      emailDate: new Date(when).toISOString(),
      ...payFields(greenhouseRange(o.pay_input_ranges)),
    });
  }
  return { listings, suspicious: state.suspicious };
}


/** A stated pay range, in whole dollars per year or per hour. Kept as numbers so it can be sorted and compared; the text is derived. */
export type PayRange = { min: number; max: number; period: "year" | "hour" };

/** "$163.6k", "$85k", "$163,650" (exact when it does not fit tenths of a thousand), "$45" per hour. Never rounds a stated figure. */
function dollars(n: number, period: PayRange["period"]): string {
  if (period === "hour" || n < 1000) return `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
  return n % 100 === 0 ? `$${n / 1000}k` : `$${n.toLocaleString("en-US")}`;
}

export function formatPay(r: PayRange): string {
  const a = dollars(r.min, r.period);
  const b = dollars(r.max, r.period);
  return `${a === b ? a : `${a}\u2013${b}`}${r.period === "hour" ? "/hr" : ""}`;
}

const validRange = (min: unknown, max: unknown): min is number => typeof min === "number" && typeof max === "number" && Number.isFinite(min) && Number.isFinite(max) && min > 0 && max >= min;

/**
 * Greenhouse lists one pay range per office. Returns the New York range when there is one, the only range when
 * there is just one, "varies" when several offices list ranges and none is New York (so a Denver figure is never
 * shown as a New York one), and nothing when no usable range is stated.
 */
export function greenhouseRange(ranges: unknown): PayRange | "varies" | undefined {
  if (!Array.isArray(ranges)) return undefined;
  const ok = ranges.filter((r): r is { min_cents: number; max_cents: number; title?: unknown } => {
    const o = r as { min_cents?: unknown; max_cents?: unknown; currency_type?: unknown } | null;
    return Boolean(o) && o!.currency_type === "USD" && validRange(o!.min_cents, o!.max_cents);
  });
  if (ok.length === 0) return undefined;
  const pick = ok.length === 1 ? ok[0] : ok.find((r) => /new york|\bNYC?\b/i.test(text(r.title)));
  if (!pick) return "varies";
  const min = pick.min_cents / 100;
  const max = pick.max_cents / 100;
  return { min, max, period: max < 1000 ? "hour" : "year" };
}

/** Ashby's salary component (a stated yearly or hourly range), or nothing. Equity and bonus lines are not pay ranges here. */
export function ashbyRange(compensation: unknown): PayRange | undefined {
  const parts = (compensation as { summaryComponents?: unknown } | null)?.summaryComponents;
  if (!Array.isArray(parts)) return undefined;
  const salary = parts.find((c) => (c as { compensationType?: unknown } | null)?.compensationType === "Salary") as { interval?: unknown; currencyCode?: unknown; minValue?: unknown; maxValue?: unknown } | undefined;
  if (!salary || salary.currencyCode !== "USD" || !validRange(salary.minValue, salary.maxValue)) return undefined;
  const interval = text(salary.interval);
  if (interval !== "1 YEAR" && interval !== "1 HOUR") return undefined;
  return { min: salary.minValue as number, max: salary.maxValue as number, period: interval === "1 HOUR" ? "hour" : "year" };
}

/** The fields a listing carries for a board's pay: the numbers when stated, and the text derived from them. */
function payFields(r: PayRange | "varies" | undefined): { pay?: string; payRange?: PayRange } {
  if (!r) return {};
  return r === "varies" ? { pay: "varies by location" } : { pay: formatPay(r), payRange: r };
}

/** An Ashby board's public job list. Same rules: built link, stated publish date, unlisted roles skipped. */
export function parseAshbyBoard(json: unknown, company: string, slug: string): Parsed {
  const listings: Listing[] = [];
  const state = { suspicious: 0 };
  if (!BOARD_SLUG.test(slug)) return { listings, suspicious: 0 };
  for (const o of rowsOf(json)) {
    const id = text(o.id);
    const when = Date.parse(text(o.publishedAt));
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) || !text(o.title) || Number.isNaN(when) || o.isListed === false) continue;
    const others = Array.isArray(o.secondaryLocations) ? o.secondaryLocations.map((s) => text((s as { location?: unknown } | null)?.location)) : [];
    const places = [text(o.location), ...others].filter(Boolean).join("; ");
    const remote = o.isRemote === true || /remote/i.test(text(o.workplaceType));
    const country = text((o.address as { postalAddress?: { addressCountry?: unknown } } | null)?.postalAddress?.addressCountry);
    accept(listings, state, {
      title: text(o.title),
      company,
      location: `${places}${remote ? " (Remote)" : ""}${country ? `, ${country}` : ""}`,
      url: `https://jobs.ashbyhq.com/${slug}/${id.toLowerCase()}`,
      source: COMPANY_SOURCE,
      emailDate: new Date(when).toISOString(),
      type: text(o.employmentType) || undefined,
      ...payFields(ashbyRange(o.compensation)),
    });
  }
  return { listings, suspicious: state.suspicious };
}
