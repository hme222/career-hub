import { readFile, unlink } from "node:fs/promises";
import path from "node:path";
import { dedupeListings, parseUxJobsWeekly, parseWellfound, roleFamily, type Listing, type Parsed } from "@/lib/discovery/parse";
import { loadRefreshToken, saveRefreshToken } from "@/lib/security/token-store";

/**
 * Google OAuth (testing mode, single owner) + a read-only Gmail query for
 * job-related mail. The refresh token lives in the macOS Keychain, never in
 * the browser or on disk.
 *
 * Google's refresh tokens for apps whose consent screen is in "Testing" status
 * can expire after a short period (7 days for external apps; confirmed against Google's OAuth docs 2026-10-26, exempt only when scopes are limited to name, email and profile); when that
 * happens Google answers `invalid_grant` and the owner must sign in again, which
 * surfaces here as ReauthRequired.
 */

/** Pre-Keychain location; migrated into the Keychain on first read, then deleted. */
const LEGACY_TOKEN_FILE = path.join(process.cwd(), ".data", "google-token.json");
export const GOOGLE_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/gmail.readonly",
].join(" ");

export function redirectUri(): string {
  return `${process.env.APP_URL ?? "http://localhost:3100"}/api/auth/google/callback`;
}

export function googleConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function authUrl(state: string): string {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID ?? "",
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: GOOGLE_SCOPES,
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

type TokenResponse = {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  id_token?: string;
};

export class ReauthRequired extends Error {
  constructor(message = "Google access expired. Reconnect Google to keep reading job mail.") {
    super(message);
    this.name = "ReauthRequired";
  }
}

export async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      ...body,
    }),
    cache: "no-store",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    if ((err as { error?: string }).error === "invalid_grant") throw new ReauthRequired();
    throw new Error(`Google token error ${res.status}`);
  }
  return res.json();
}

/** Exchanges the callback code, stores the refresh token, returns the account email. */
export async function completeSignIn(code: string): Promise<string> {
  const t = await tokenRequest({
    code,
    grant_type: "authorization_code",
    redirect_uri: redirectUri(),
  });
  const claims = JSON.parse(
    Buffer.from((t.id_token ?? "").split(".")[1] ?? "", "base64url").toString() || "{}",
  );
  const email: string = (claims.email ?? "").toLowerCase();
  if (email && email === process.env.OWNER_EMAIL?.trim().toLowerCase() && t.refresh_token) {
    await saveRefreshToken(t.refresh_token);
  }
  return email;
}

async function migrateLegacyToken(): Promise<string | null> {
  try {
    const token: string = JSON.parse(await readFile(LEGACY_TOKEN_FILE, "utf8")).refresh_token;
    if (!token) return null;
    await saveRefreshToken(token);
    await unlink(LEGACY_TOKEN_FILE);
    return token;
  } catch {
    return null;
  }
}

export async function accessToken(): Promise<string> {
  const refresh = (await loadRefreshToken()) ?? (await migrateLegacyToken());
  if (!refresh) throw new ReauthRequired("Gmail not connected. Sign in with Google again.");
  return (await tokenRequest({ grant_type: "refresh_token", refresh_token: refresh }))
    .access_token;
}

export type MailStatus = "offer" | "interview" | "rejected" | "applied" | "other" | "noise";

export type MailItem = {
  id: string;
  from: string;
  company: string;
  subject: string;
  snippet: string;
  date: string;
  status: MailStatus;
  /** In the Gmail trash. Still counted: a deleted rejection is still a rejection. */
  deleted?: boolean;
};

const QUERY =
  'newer_than:60d (subject:(application OR applying OR interview OR offer OR recruiter OR "your candidacy" OR "next steps") OR "thank you for applying" OR "your application" OR "your recent application" OR "we appreciate your interest" OR "thank you for your interest") -category:promotions -in:spam';

/** Newsletters, event invites and marketing that mention interviews or offers without being about an application. */
const NOISE_SENDER = /(substack|luma-mail|eventbrite|hiretechladies|codeplatoon|thegenacademy|member\.americanexpress|newsletter|@e\.|@email\.|@mail\.(?!amazon\.jobs))/i;

/** Where the owner already works (part-time): its mail is never a to-do. */
const OWN_EMPLOYER_SENDER = /mercor/i;

/** Google Calendar reminders for events already on your own calendar, such as a webinar called "...Interview...". An "Invitation:" from a recruiter is not matched. */
const CALENDAR_REMINDER_SENDER = /calendar-notification@google\.com/i;

export function classify(text: string, from = ""): MailStatus {
  if (NOISE_SENDER.test(from)) return "noise";
  if (CALENDAR_REMINDER_SENDER.test(from) && /^\s*(notification|reminder)\s*:/i.test(text)) return "noise";
  if (OWN_EMPLOYER_SENDER.test(from)) return "other";
  const t = text.toLowerCase();
  if (
    /(unfortunately|not (be )?moving forward|other candidates|decided not to|will not be proceeding|no longer (under )?consider)/.test(t) ||
    /(you were not (selected|chosen)|not been selected|were not\b|(we['’]ve|we have) carefully|carefully (reviewed|considered)|decided to (move|proceed|pursue) (forward )?with (other|another)|position has been filled)/.test(t)
  )
    return "rejected";
  if (/(offer letter|pleased to offer|extend (you )?an offer|job offer)/.test(t)) return "offer";
  if (/(interview|schedule a (call|chat)|availability|phone screen|next steps)/.test(t))
    return "interview";
  if (/(thank you for applying|received your application|application (has been )?received|application submitted)/.test(t))
    return "applied";
  return "other";
}

function companyFrom(from: string): string {
  const name = from.match(/^"?([^"<]+?)"?\s*</)?.[1]?.trim();
  const domain = from.match(/@([\w.-]+)/)?.[1]?.split(".").slice(-2, -1)[0];
  const generic = /(greenhouse|lever|workday|ashby|linkedin|myworkday|icims|smartrecruiters)/i;
  if (domain && !generic.test(domain)) return domain[0].toUpperCase() + domain.slice(1);
  return name ?? domain ?? from;
}

export async function getJobMail(limit = 30): Promise<MailItem[]> {
  const token = await accessToken();
  const headers = { Authorization: `Bearer ${token}` };
  const list = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${new URLSearchParams({
      q: QUERY,
      maxResults: String(limit),
      includeSpamTrash: "true", // a rejection you deleted still counts; -in:spam in QUERY keeps real spam out
    })}`,
    { headers, cache: "no-store" },
  );
  if (!list.ok) throw new Error(`Gmail list error ${list.status}`);
  const ids: { id: string }[] = (await list.json()).messages ?? [];

  const items = await Promise.all(
    ids.map(async ({ id }): Promise<MailItem | null> => {
      const r = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
        { headers, cache: "no-store" },
      );
      if (!r.ok) return null;
      const m = await r.json();
      const h = (n: string): string =>
        m.payload?.headers?.find((x: { name: string }) => x.name === n)?.value ?? "";
      const subject = h("Subject");
      const from = h("From");
      return {
        id,
        from,
        company: companyFrom(from),
        subject,
        snippet: m.snippet ?? "",
        date: new Date(Number(m.internalDate)).toISOString(),
        status: classify(`${subject} ${m.snippet ?? ""}`, from),
        deleted: (m.labelIds ?? []).includes("TRASH"),
      };
    }),
  );
  return items.filter((x): x is MailItem => x !== null).filter(keepMail);
}

/**
 * Deleted mail is searched too, because a rejection you deleted is still a
 * rejection. Only outcomes survive from the trash (rejected, applied); a
 * deleted interview or offer is not a to-do and deleted marketing is noise.
 */
export function keepMail(m: Pick<MailItem, "deleted" | "status">): boolean {
  return !m.deleted || m.status === "rejected" || m.status === "applied";
}

export type AlertJob = { title: string; url: string; source: string; emailDate: string };

const ALERT_QUERY =
  'newer_than:30d (from:(jobalerts-noreply@linkedin.com OR jobs-noreply@linkedin.com OR jobs-listings@linkedin.com OR alert@indeed.com OR noreply@indeed.com OR noreply@glassdoor.com) OR subject:("job alert" OR "new jobs" OR "jobs for you" OR "jobs you may like"))';

type Part = { mimeType?: string; body?: { data?: string }; parts?: Part[] };

function htmlOf(part: Part | undefined): string {
  if (!part) return "";
  if (part.mimeType === "text/html" && part.body?.data)
    return Buffer.from(part.body.data, "base64url").toString("utf8");
  return (part.parts ?? []).map(htmlOf).join("");
}

function jobsFromHtml(html: string, source: string, emailDate: string): AlertJob[] {
  const out: AlertJob[] = [];
  const re = /<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  for (const m of html.matchAll(re)) {
    const url = m[1].replace(/&amp;/g, "&");
    const title = m[2].replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
    if (!/(\/jobs\/view|\/comm\/jobs\/view|indeed\.com\/(rc\/clk|viewjob)|glassdoor\.com\/job)/i.test(url)) continue;
    if (title.length < 4 || title.length > 120 || /^(view|see|apply|unsubscribe)/i.test(title)) continue;
    out.push({ title, url, source, emailDate });
  }
  return out;
}

/** Jobs listed inside job-alert emails, deduped by title, newest first. */
export async function getAlertJobs(limit = 15): Promise<AlertJob[]> {
  const headers = { Authorization: `Bearer ${await accessToken()}` };
  const list = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${new URLSearchParams({
      q: ALERT_QUERY,
      maxResults: String(limit),
    })}`,
    { headers, cache: "no-store" },
  );
  if (!list.ok) throw new Error(`Gmail alerts error ${list.status}`);
  const ids: { id: string }[] = (await list.json()).messages ?? [];
  const batches = await Promise.all(
    ids.map(async ({ id }) => {
      const r = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=full`,
        { headers, cache: "no-store" },
      );
      if (!r.ok) return [];
      const m = await r.json();
      const from: string = m.payload?.headers?.find((x: { name: string }) => x.name === "From")?.value ?? "";
      const source = /linkedin/i.test(from) ? "LinkedIn" : /indeed/i.test(from) ? "Indeed" : /glassdoor/i.test(from) ? "Glassdoor" : "Email alert";
      return jobsFromHtml(htmlOf(m.payload), source, new Date(Number(m.internalDate)).toISOString());
    }),
  );
  const seen = new Set<string>();
  return batches
    .flat()
    .sort((a, b) => b.emailDate.localeCompare(a.emailDate))
    .filter((j) => (seen.has(j.title.toLowerCase()) ? false : (seen.add(j.title.toLowerCase()), true)));
}

export type Discovery = { jobs: Listing[]; suspicious: number; issues: number };

const DISCOVERY_SOURCES: { q: string; max: number; parse: (html: string, date: string) => Parsed }[] = [
  { q: 'newer_than:30d subject:"UX Jobs Weekly"', max: 4, parse: parseUxJobsWeekly },
  { q: "newer_than:30d from:wellfound.com subject:jobs", max: 3, parse: parseWellfound },
];

/**
 * Jobs for the three target roles from the UX Jobs Weekly newsletter, Wellfound
 * emails and the LinkedIn/Indeed/Glassdoor alerts, in New York City or remote
 * US. Read-only; each posting appears once (job key).
 */
export async function getDiscoveredJobs(): Promise<Discovery> {
  const headers = { Authorization: `Bearer ${await accessToken()}` };
  const fetched = await Promise.all(
    DISCOVERY_SOURCES.map(async (src) => {
      const list = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages?${new URLSearchParams({ q: src.q, maxResults: String(src.max) })}`,
        { headers, cache: "no-store" },
      );
      if (!list.ok) throw new Error(`Gmail discovery error ${list.status}`);
      const ids: { id: string }[] = (await list.json()).messages ?? [];
      return Promise.all(
        ids.map(async ({ id }): Promise<Parsed | null> => {
          const r = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=full`, { headers, cache: "no-store" });
          if (!r.ok) return null;
          const m = await r.json();
          return src.parse(htmlOf(m.payload), new Date(Number(m.internalDate)).toISOString());
        }),
      );
    }),
  );
  const parsed = fetched.flat().filter((x): x is Parsed => x !== null);
  const alerts = await getAlertJobs().catch(() => []);
  const fromAlerts: Listing[] = alerts.flatMap((a) => {
    const family = roleFamily(a.title);
    return family ? [{ title: a.title, company: "", location: "", url: a.url, source: a.source, emailDate: a.emailDate, family, employment: "full-time" as const }] : [];
  });
  return {
    jobs: dedupeListings([...parsed.flatMap((p) => p.listings), ...fromAlerts]),
    suspicious: parsed.reduce((n, p) => n + p.suspicious, 0),
    issues: parsed.length,
  };
}

export type MercorKind = "payout" | "paused" | "work" | "promo" | "other";
export type MercorMail = { id: string; subject: string; date: string; kind: MercorKind };

/** Mercor is the owner's part-time work, so its mail gets its own card and never counts as a job-hunt to-do. */
export function mercorKind(subject: string): MercorKind {
  const t = subject.toLowerCase();
  if (/payout|payment|paid/.test(t)) return "payout";
  if (/paused|pause|on hold/.test(t)) return "paused";
  if (/bonus|refer\b|refer \d|referral/.test(t)) return "promo";
  if (/task|project|role|offer|opportunity|next steps|action requested|odin/.test(t)) return "work";
  return "other";
}

export async function getMercorMail(limit = 20): Promise<MercorMail[]> {
  const headers = { Authorization: `Bearer ${await accessToken()}` };
  const list = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${new URLSearchParams({
      q: 'from:mercor.com newer_than:90d -subject:"Sign in to Mercor"',
      maxResults: String(limit),
    })}`,
    { headers, cache: "no-store" },
  );
  if (!list.ok) throw new Error(`Gmail Mercor error ${list.status}`);
  const ids: { id: string }[] = (await list.json()).messages ?? [];
  const items = await Promise.all(
    ids.map(async ({ id }): Promise<MercorMail | null> => {
      const r = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=metadata&metadataHeaders=Subject`,
        { headers, cache: "no-store" },
      );
      if (!r.ok) return null;
      const m = await r.json();
      const subject: string = m.payload?.headers?.find((x: { name: string }) => x.name === "Subject")?.value ?? "";
      return { id, subject, date: new Date(Number(m.internalDate)).toISOString(), kind: mercorKind(subject) };
    }),
  );
  return items.filter((x): x is MercorMail => x !== null).toSorted((a, b) => b.date.localeCompare(a.date));
}

export type LinkedInMailStat = { id: string; date: string; label: string; value: number };

/** "your posts got 756 impressions last week" and similar subject lines; the only LinkedIn analytics that arrive without an export. */
export function linkedInStatFromSubject(subject: string): { label: string; value: number } | null {
  const m = subject.replace(/,/g, "").match(/\b(?:got|had|received)\s+(\d+)\s+(post impressions|impressions|profile views|search appearances|views)\b/i);
  if (m) return { label: m[2].toLowerCase().replace(/^views$/, "profile views"), value: Number(m[1]) };
  const v = subject.replace(/,/g, "").match(/\b(\d+)\s+(?:people\s+)?viewed your profile\b/i);
  return v ? { label: "profile views", value: Number(v[1]) } : null;
}

export async function getLinkedInMailStats(): Promise<LinkedInMailStat[]> {
  const headers = { Authorization: `Bearer ${await accessToken()}` };
  const list = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${new URLSearchParams({
      q: "from:linkedin.com newer_than:120d (impressions OR viewed OR \"search appearances\" OR \"profile views\")",
      maxResults: "30",
    })}`,
    { headers, cache: "no-store" },
  );
  if (!list.ok) throw new Error(`Gmail LinkedIn error ${list.status}`);
  const ids: { id: string }[] = (await list.json()).messages ?? [];
  const items = await Promise.all(
    ids.map(async ({ id }): Promise<LinkedInMailStat | null> => {
      const r = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=metadata&metadataHeaders=Subject`, { headers, cache: "no-store" });
      if (!r.ok) return null;
      const m = await r.json();
      const subject: string = m.payload?.headers?.find((x: { name: string }) => x.name === "Subject")?.value ?? "";
      const stat = linkedInStatFromSubject(subject);
      return stat ? { id, date: new Date(Number(m.internalDate)).toISOString(), ...stat } : null;
    }),
  );
  return items.filter((x): x is LinkedInMailStat => x !== null).toSorted((a, b) => b.date.localeCompare(a.date));
}
