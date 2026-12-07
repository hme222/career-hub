import { readFile, unlink } from "node:fs/promises";
import path from "node:path";
import { getBoardListings } from "@/lib/discovery/board";
import { getCompanyListings } from "@/lib/discovery/companies";
import { dedupeListings, freshListings, htmlToText, parseUxJobsWeekly, parseWellfound, roleFamily, type Listing, type Parsed } from "@/lib/discovery/parse";
import { readGaHistory, saveGaReports } from "./ga-history";
import { gaPeriodFromSubject, parseGaReport, type GaReport } from "./ga-report";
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

/**
 * Time limit for one Google request, including reading its body. Without one,
 * a stalled connection waits for Node's 5-minute socket timeouts, and the
 * dashboard chains several requests, so one stall held the page for 8 to 10
 * minutes.
 */
export const GOOGLE_TIMEOUT_MS = 10_000;

const isTimeout = (e: unknown): boolean =>
  e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");

/**
 * GET a Gmail API address and parse the JSON, inside GOOGLE_TIMEOUT_MS. Throws
 * a short, readable error on a timeout or an error status; never echoes the body.
 */
let inFlight = 0;

/** What a timeout log line says. Path only: the query string can hold search terms from the mailbox. */
export function timeoutLogLine(url: string, ms: number, others: number, elapsedMs: number): string {
  let where = "unknown";
  try {
    where = new URL(url).pathname;
  } catch {
    // keep "unknown"
  }
  return `[gmail] timed out: ${where} after ${elapsedMs}ms (limit ${ms}ms), ${others} other Gmail request${others === 1 ? "" : "s"} in flight`;
}

export async function gmailJson<T = unknown>(url: string, token: string, label = "Gmail", ms = GOOGLE_TIMEOUT_MS): Promise<T> {
  const started = Date.now();
  inFlight++;
  try {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(ms) });
    if (res.status === 401) forgetAccessToken(); // the next load asks Google for a fresh one
    if (!res.ok) throw new Error(`${label} error ${res.status}`);
    return (await res.json()) as T;
  } catch (e) {
    if (isTimeout(e)) {
      // Server log only, so the page's messages stay as they are. Shows whether stalls come when many requests run at once.
      console.warn(timeoutLogLine(url, ms, inFlight - 1, Date.now() - started));
      throw new Error(`${label} did not answer within ${Math.round(ms / 1000)} seconds`);
    }
    throw e;
  } finally {
    inFlight--;
  }
}

/** Like gmailJson, but null on any failure: for one message in a list, where the rest can still be shown. */
export async function gmailJsonOrNull<T = unknown>(url: string, token: string, ms = GOOGLE_TIMEOUT_MS): Promise<T | null> {
  return gmailJson<T>(url, token, "Gmail", ms).catch(() => null);
}

export async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  try {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID ?? "",
        client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
        ...body,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(GOOGLE_TIMEOUT_MS),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      if ((err as { error?: string }).error === "invalid_grant") throw new ReauthRequired();
      throw new Error(`Google token error ${res.status}`);
    }
    return await res.json();
  } catch (e) {
    if (isTimeout(e)) throw new Error(`Google sign-in did not answer within ${GOOGLE_TIMEOUT_MS / 1000} seconds`);
    throw e;
  }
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
    forgetAccessToken();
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

/**
 * One access token shared by every loader on the page (and by later loads until
 * a minute before it expires), so a page load makes one Keychain read and one
 * token request instead of six. Held in this server's memory only.
 */
let shared: { token: string; until: number } | null = null;
let pending: Promise<string> | null = null;

/** Drops the shared access token, for example after a new sign-in. */
export function forgetAccessToken(): void {
  shared = null;
  pending = null;
}

export async function accessToken(): Promise<string> {
  if (shared && Date.now() < shared.until) return shared.token;
  pending ??= (async () => {
    try {
      const refresh = (await loadRefreshToken()) ?? (await migrateLegacyToken());
      if (!refresh) throw new ReauthRequired("Gmail not connected. Sign in with Google again.");
      const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: refresh });
      shared = { token: t.access_token, until: Date.now() + Math.max(0, (t.expires_in ?? 0) - 60) * 1000 };
      return t.access_token;
    } finally {
      pending = null;
    }
  })();
  return pending;
}

/** The parts of a Gmail message resource the dashboard reads. */
type GmailMessage = {
  snippet?: string;
  internalDate?: string;
  labelIds?: string[];
  payload?: Part & { headers?: { name: string; value: string }[] };
};

export type MailStatus = "offer" | "interview" | "rejected" | "applied" | "other" | "noise";

export type MailItem = {
  id: string;
  /** Gmail thread, used to tell whether you already replied. */
  threadId: string;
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

/** Out-of-office and automatic replies, often to your own outreach: they repeat its subject, so they look like an interview. */
const AUTO_REPLY = /^\s*(automatic reply|auto[- ]?reply|out of (the )?office)\b/i;

/** Bounce messages repeat the subject you sent, so they look like the email that bounced. */
const BOUNCE_SENDER = /(postmaster@|mailer-daemon@)/i;
const BOUNCE_TEXT = /^\s*(undeliverable|delivery status notification|mail delivery (failed|subsystem)|returned mail)\b/i;

/** Mailing lists, and webinar recordings or invites whose titles mention interviews. */
const LIST_SENDER = /@list\./i;
const WEBINAR = /(recording available|watch the replay|webinar)/i;

/**
 * Grad-school admissions offices and application services. Their interviews are
 * admissions interviews, which the Graduate programs card already tracks. Only
 * admissions mailboxes: a university's hiring team (any .edu) still counts.
 */
const ADMISSIONS_SENDER = /(\b(apply|grad|graduate)?admissions?@|\bapplygrad@|\bgradadmit|@[\w.-]*myliaison\.com\b)/i;

/**
 * An acceptance into a degree program. Admissions offices often write from a
 * department address the sender check above does not know, so the wording
 * counts too: "accepted into" a master's, MS, MFA, graduate program or PhD is a
 * Graduate programs item, never a job offer. Kept narrow on purpose.
 */
const DEGREE_ACCEPTANCE = /\b(accepted|admitted)\s+(in)?to\b[^.]{0,80}\b(m\.?s\.?|m\.?f\.?a\.?|master'?s?|graduate|ph\.?d)\b/i;

/** A real request to meet, as opposed to "we'll keep you updated about next steps". */
const STRONG_INTERVIEW = /(interview|schedule a (call|chat)|phone screen|set up a (call|time)|your availability|times? that work)/;

export function classify(text: string, from = ""): MailStatus {
  if (NOISE_SENDER.test(from) || LIST_SENDER.test(from) || BOUNCE_SENDER.test(from)) return "noise";
  if (AUTO_REPLY.test(text) || BOUNCE_TEXT.test(text) || WEBINAR.test(text)) return "noise";
  if (ADMISSIONS_SENDER.test(from) || DEGREE_ACCEPTANCE.test(text)) return "other";
  if (CALENDAR_REMINDER_SENDER.test(from) && /^\s*(notification|reminder)\s*:/i.test(text)) return "noise";
  if (OWN_EMPLOYER_SENDER.test(from)) return "other";
  const t = text.toLowerCase();
  if (
    /(unfortunately|not (be )?moving forward|other candidates|decided not to|will not be proceeding|no longer (under )?consider)/.test(t) ||
    /(you were not (selected|chosen)|not been selected|were not\b|(we['’]ve|we have) carefully|carefully (reviewed|considered)|decided to (move|proceed|pursue) (forward )?with (other|another)|position has been filled)/.test(t)
  )
    return "rejected";
  if (/(offer letter|pleased to offer|extend (you )?an offer|job offer)/.test(t)) return "offer";
  // A thank-you-for-applying note counts as applied unless it actually asks to meet.
  const applied = /(thank(s| you) for applying|received your application|application (has been )?received|application submitted)/.test(t);
  if (applied && !STRONG_INTERVIEW.test(t)) return "applied";
  if (/(interview|schedule a (call|chat)|availability|phone screen|next steps)/.test(t))
    return "interview";
  if (applied) return "applied";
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
  const list = await gmailJson<{ messages?: { id: string; threadId: string }[] }>(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${new URLSearchParams({
      q: QUERY,
      maxResults: String(limit),
      includeSpamTrash: "true", // a rejection you deleted still counts; -in:spam in QUERY keeps real spam out
    })}`,
    token,
    "Gmail list",
  );
  return readMessages(list.messages ?? [], token);
}

/** Reads each listed message's headers and sorts it. One that fails is skipped, so the rest still show. */
async function readMessages(ids: { id: string; threadId: string }[], token: string): Promise<MailItem[]> {
  const items = await Promise.all(
    ids.map(async ({ id, threadId }): Promise<MailItem | null> => {
      const m = await gmailJsonOrNull<GmailMessage>(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
        token,
      );
      if (!m) return null;
      const h = (n: string): string =>
        m.payload?.headers?.find((x) => x.name === n)?.value ?? "";
      const subject = h("Subject");
      const from = h("From");
      return {
        id,
        threadId,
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
 * Interview and offer emails get their own search, page by page, so a busy week
 * of other job mail can never push an unanswered one out of the 30 newest that
 * getJobMail reads. It is a narrower form of QUERY, so it finds nothing new,
 * only nothing less. Trash is left out (a deleted interview is not a to-do), and
 * so is mail you sent: your own outreach is not waiting on you.
 */
const NEEDS_QUERY = `${QUERY} -in:trash -from:me (interview OR offer OR availability OR "phone screen" OR "next steps" OR "schedule a call" OR "schedule a chat")`;

/** A safety stop far above a real inbox (60 days of interview and offer mail), so a bad page token cannot loop forever. */
const NEEDS_MAX_PAGES = 5;

export async function getNeedsMail(): Promise<MailItem[]> {
  const token = await accessToken();
  const ids: { id: string; threadId: string }[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < NEEDS_MAX_PAGES; page++) {
    const params = new URLSearchParams({ q: NEEDS_QUERY, maxResults: "100" });
    if (pageToken) params.set("pageToken", pageToken);
    const list = await gmailJson<{ messages?: { id: string; threadId: string }[]; nextPageToken?: string }>(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params}`,
      token,
      "Gmail interview search",
    );
    ids.push(...(list.messages ?? []));
    pageToken = list.nextPageToken;
    if (!pageToken) break;
  }
  return (await readMessages(ids, token)).filter((m) => m.status === "interview" || m.status === "offer");
}

/** Job mail plus the separate interview and offer search, each email once. */
export function mergeMail(jobMail: MailItem[], needsMail: MailItem[]): MailItem[] {
  const seen = new Set(jobMail.map((m) => m.id));
  return [...jobMail, ...needsMail.filter((m) => !seen.has(m.id))];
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
  const token = await accessToken();
  const list = await gmailJson<{ messages?: { id: string }[] }>(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${new URLSearchParams({
      q: ALERT_QUERY,
      maxResults: String(limit),
    })}`,
    token,
    "Gmail alerts",
  );
  const ids = list.messages ?? [];
  const batches = await Promise.all(
    ids.map(async ({ id }) => {
      const m = await gmailJsonOrNull<GmailMessage>(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=full`, token);
      if (!m) return [];
      const from: string = m.payload?.headers?.find((x) => x.name === "From")?.value ?? "";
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

/** How long the dashboard waits for a fresh read of the UX Jobs board before showing the cached copy. */
const BOARD_WAIT_MS = 12_000;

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
  const token = await accessToken();
  // The alerts, the board and the watched companies do not depend on the newsletters, so all four run at once.
  const [fetched, alerts, board, companies] = await Promise.all([
    Promise.all(
      DISCOVERY_SOURCES.map(async (src) => {
        const list = await gmailJson<{ messages?: { id: string }[] }>(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages?${new URLSearchParams({ q: src.q, maxResults: String(src.max) })}`,
          token,
          "Gmail discovery",
        );
        return Promise.all(
          (list.messages ?? []).map(async ({ id }): Promise<Parsed | null> => {
            const m = await gmailJsonOrNull<GmailMessage>(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=full`, token);
            return m ? src.parse(htmlOf(m.payload), new Date(Number(m.internalDate)).toISOString()) : null;
          }),
        );
      }),
    ),
    getAlertJobs().catch(() => [] as AlertJob[]),
    getBoardListings(new Date(), { waitMs: BOARD_WAIT_MS }).catch(() => ({ listings: [] as Listing[], suspicious: 0 })),
    getCompanyListings(new Date(), { waitMs: BOARD_WAIT_MS }).catch(() => ({ listings: [] as Listing[], suspicious: 0 })),
  ]);
  const parsed = fetched.flat().filter((x): x is Parsed => x !== null);
  const fromAlerts: Listing[] = alerts.flatMap((a) => {
    const family = roleFamily(a.title);
    return family ? [{ title: a.title, company: "", location: "", url: a.url, source: a.source, emailDate: a.emailDate, family, employment: "full-time" as const }] : [];
  });
  return {
    jobs: freshListings(dedupeListings([...parsed.flatMap((p) => p.listings), ...fromAlerts, ...board.listings, ...companies.listings]), new Date().toISOString().slice(0, 10)),
    suspicious: parsed.reduce((n, p) => n + p.suspicious, 0) + board.suspicious + companies.suspicious,
    issues: parsed.length,
  };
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
  const token = await accessToken();
  const list = await gmailJson<{ messages?: { id: string }[] }>(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${new URLSearchParams({
      q: "from:linkedin.com newer_than:120d (impressions OR viewed OR \"search appearances\" OR \"profile views\")",
      maxResults: "30",
      includeSpamTrash: "true", // a stats email you deleted still has the numbers; promotions and spam senders are not matched by this query
    })}`,
    token,
    "Gmail LinkedIn",
  );
  const ids = list.messages ?? [];
  const items = await Promise.all(
    ids.map(async ({ id }): Promise<LinkedInMailStat | null> => {
      const m = await gmailJsonOrNull<GmailMessage>(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=metadata&metadataHeaders=Subject`, token);
      if (!m) return null;
      const subject: string = m.payload?.headers?.find((x) => x.name === "Subject")?.value ?? "";
      const stat = linkedInStatFromSubject(subject);
      return stat ? { id, date: new Date(Number(m.internalDate)).toISOString(), ...stat } : null;
    }),
  );
  return items.filter((x): x is LinkedInMailStat => x !== null).toSorted((a, b) => b.date.localeCompare(a.date));
}

/**
 * Google Analytics performance-report emails for the portfolio, as Gmail has them now.
 * Only mail from Google's own analytics address is read, and only the figures
 * the email states are kept (see ga-report.ts).
 */
async function readGaReportsFromGmail(): Promise<GaReport[]> {
  const token = await accessToken();
  const list = await gmailJson<{ messages?: { id: string }[] }>(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${new URLSearchParams({
      q: 'from:analytics-noreply@google.com subject:"performance report" newer_than:180d',
      maxResults: "8",
      includeSpamTrash: "true", // a report you deleted still has the numbers; the query matches one Google sender only
    })}`,
    token,
    "Gmail Google Analytics",
  );
  const items = await Promise.all(
    (list.messages ?? []).map(async ({ id }): Promise<GaReport | null> => {
      const m = await gmailJsonOrNull<GmailMessage>(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=full`, token);
      if (!m) return null;
      const header = (name: string) => m.payload?.headers?.find((x) => x.name.toLowerCase() === name)?.value ?? "";
      // The search matched the sender; check the header too, so a forwarded or look-alike message is not read as a report.
      if (!/<analytics-noreply@google\.com>\s*$|^analytics-noreply@google\.com$/i.test(header("from").trim())) return null;
      const body = parseGaReport(htmlToText(htmlOf(m.payload)));
      return body ? { id, date: new Date(Number(m.internalDate)).toISOString(), period: gaPeriodFromSubject(header("subject")), ...body } : null;
    }),
  );
  return items.filter((x): x is GaReport => x !== null).toSorted((a, b) => b.date.localeCompare(a.date));
}

/**
 * Every report the hub has ever read, newest first: what Gmail has now, added
 * to the record saved on this Mac. If Gmail cannot be read, the saved record
 * is shown on its own; if there is no saved record either, the error is passed on.
 */
export async function getGaReports(): Promise<GaReport[]> {
  let fresh: GaReport[];
  try {
    fresh = await readGaReportsFromGmail();
  } catch (e) {
    const saved = await readGaHistory();
    if (saved.length) return saved;
    throw e;
  }
  return saveGaReports(fresh);
}
