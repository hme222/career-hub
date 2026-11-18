import { accessToken } from "./gmail";

/**
 * Email with admissions offices for UX and design programs: the mail you sent
 * and what came back. Read-only; Gmail metadata and the preview line only, kept
 * on this Mac. Nothing here sends, replies or labels anything.
 *
 * The rules below are the "parameters". They are plain regular expressions and
 * day counts so each one can be read, tested and changed.
 */

/** Days of silence after your last message before it is worth a polite nudge, and before it counts as gone quiet. */
export const ADMISSIONS_NUDGE_DAYS = 7;
export const ADMISSIONS_QUIET_DAYS = 21;
/** How far back to look. A program cycle runs about a year. */
export const ADMISSIONS_LOOKBACK_DAYS = 540;

/** A thread is about admissions when the other side is a school, an admissions mailbox or a known program provider... */
const SCHOOL_ADDRESS = /(@[\w.-]+\.edu\b|\b(grad)?admissions?@|\bgradadmit|\benrollment@|\bapply@|@(generalassemb\.ly|ga\.co|springboard\.com|designlab\.com|careerfoundry\.com|interaction-design\.org|bloomtech\.com|pursuit\.org|fullstackacademy\.com|flatironschool\.com|coursera\.org|emeritus\.org|2u\.com)\b)/i;
/** ...and the text is about applying to a program, not to a job. */
const ADMISSIONS_WORDS = /\b(admissions?|apply(ing)? to (the )?(program|master|ms|mfa|certificate|bootcamp)|graduate (program|school|studies)|master['’]?s|\bm\.?s\.? in\b|\bmfa\b|\bmps\b|certificate program|bootcamp|cohort|information session|info session|program director|program coordinator|application fee|letters? of recommendation|transcripts?|tuition|financial aid|scholarship)\b/i;
/** The fields you are asking about. Needed unless the sender is a .edu or an admissions mailbox. */
const FIELD_WORDS = /\b(ux|user experience|hci|human[- ]computer|interaction design|human factors|design research|product design|service design|information design|ui\/ux)\b/i;
const PERSONAL_JOB_WORDS = /\b(job|position|role|recruiter|hiring manager|salary)\b/i;

export type AdmissionsStatus =
  | "admitted"
  | "waitlisted"
  | "denied"
  | "action-needed"
  | "interview"
  | "applied"
  | "replied"
  | "waiting"
  | "info"
  | "marketing";

export type AdmissionsMsg = {
  from: string;
  to: string;
  subject: string;
  snippet: string;
  /** ISO timestamp. */
  date: string;
  /** Sent by you (Gmail's SENT label). */
  sent: boolean;
  /** Carries an unsubscribe header: a mailing list, not a person. */
  bulk: boolean;
};

export type AdmissionsThread = {
  id: string;
  school: string;
  subject: string;
  status: AdmissionsStatus;
  firstDate: string;
  lastDate: string;
  count: number;
  sentCount: number;
  lastFrom: "me" | "them";
  daysSince: number;
  /** The next move is yours: they asked for something, offered an interview, or admitted you. */
  yourMove: boolean;
  /** You wrote last and heard nothing for ADMISSIONS_NUDGE_DAYS or more. */
  nudge: boolean;
  /** You wrote last and heard nothing for ADMISSIONS_QUIET_DAYS or more. */
  quiet: boolean;
  /** A deadline phrase exactly as the email wrote it, if one was there. */
  deadline?: string;
};

const addr = (s: string) => s.match(/[\w.+-]+@[\w.-]+\.\w+/)?.[0]?.toLowerCase() ?? "";

/** "admissions@gc.cuny.edu" → "CUNY"; "grad@cs.nyu.edu" → "NYU"; "hello@designlab.com" → "Designlab". */
export function schoolFrom(address: string): string {
  const host = addr(address).split("@")[1] ?? "";
  const parts = host.split(".");
  const edu = parts.at(-1) === "edu";
  const label = parts.at(-2) ?? host;
  if (!label) return address;
  return edu && label.length <= 5 ? label.toUpperCase() : label[0].toUpperCase() + label.slice(1);
}

/** The side that is not you. */
function counterpart(msgs: AdmissionsMsg[]): string {
  const them = msgs.find((m) => !m.sent);
  return them ? them.from : (msgs.find((m) => m.sent)?.to ?? "");
}

export function isAdmissionsThread(msgs: AdmissionsMsg[]): boolean {
  if (!msgs.length) return false;
  const people = msgs.map((m) => (m.sent ? m.to : m.from)).join(" ");
  const text = msgs.map((m) => `${m.subject} ${m.snippet}`).join(" ");
  const school = SCHOOL_ADDRESS.test(people);
  if (!school) return false;
  if (!ADMISSIONS_WORDS.test(`${text} ${people}`)) return false;
  const edu = /@[\w.-]+\.edu\b|admissions?@/i.test(people);
  if (!edu && !FIELD_WORDS.test(text)) return false;
  // A school's job board or recruiting mail is not admissions.
  return !(PERSONAL_JOB_WORDS.test(msgs[0].subject) && !ADMISSIONS_WORDS.test(msgs[0].subject));
}

const DENIED = /(unable to (offer|admit)|not (be )?(able to )?(offer|admit)|regret to inform|decided not to (offer|admit)|will not be (offered|admitted)|application (was|has been) denied|we are sorry to inform)/i;
const WAITLISTED = /(wait[- ]?list)/i;
const ADMITTED = /(congratulations|pleased to (offer|inform you)|offer of admission|you (have been|are|were) (admitted|accepted)|admitted to|accepted (in)?to)/i;
const INTERVIEW = /(interview|schedule a (call|conversation|meeting|chat)|meet with (our|the) (admissions|faculty|program))/i;
const ACTION = /(missing|incomplete|outstanding|still need|(please|kindly) (submit|upload|send|provide|complete|confirm)|letters? of recommendation|recommenders?|application fee|official transcripts?|action required)/i;
const APPLIED = /(received your application|application (has been )?(received|submitted|complete)|thank you for applying|your application to)/i;
const INFO = /(information session|info session|webinar|open house|virtual event|brochure|learn more|requested information|request for information)/i;
const DEADLINE = /deadline[^.\n]{0,50}?((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}(?:,? \d{4})?)/i;

export function buildThread(id: string, all: AdmissionsMsg[], today: string): AdmissionsThread {
  const msgs = all.toSorted((a, b) => a.date.localeCompare(b.date));
  const last = msgs.at(-1)!;
  const lastFrom = last.sent ? "me" : "them";
  const sentCount = msgs.filter((m) => m.sent).length;
  const lastThem = msgs.toReversed().find((m) => !m.sent);
  const T = lastThem ? `${lastThem.subject} ${lastThem.snippet}` : "";
  const bulkOnly = sentCount === 0 && msgs.every((m) => m.bulk);

  let status: AdmissionsStatus;
  if (lastThem && DENIED.test(T)) status = "denied";
  else if (lastThem && WAITLISTED.test(T)) status = "waitlisted";
  else if (lastThem && ADMITTED.test(T) && !/\b(not|unable)\b[^.]{0,30}(admit|accept)/i.test(T)) status = "admitted";
  else if (lastThem && INTERVIEW.test(T) && lastFrom === "them") status = "interview";
  else if (lastThem && ACTION.test(T) && lastFrom === "them") status = "action-needed";
  else if (lastThem && APPLIED.test(T)) status = "applied";
  else if (lastThem && INFO.test(T)) status = "info";
  else status = lastFrom === "me" ? "waiting" : "replied";
  if (bulkOnly && ["action-needed", "info", "replied", "waiting"].includes(status)) status = "marketing";

  const daysSince = Math.max(0, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(last.date)) / 86_400_000));
  const waiting = lastFrom === "me" && status === "waiting";
  const deadline = msgs.map((m) => `${m.subject} ${m.snippet}`.match(DEADLINE)?.[1]).findLast(Boolean);

  return {
    id,
    school: schoolFrom(counterpart(msgs)),
    subject: msgs[0].subject || "(no subject)",
    status,
    firstDate: msgs[0].date,
    lastDate: last.date,
    count: msgs.length,
    sentCount,
    lastFrom,
    daysSince,
    yourMove: status === "action-needed" || status === "interview" || status === "admitted",
    nudge: waiting && daysSince >= ADMISSIONS_NUDGE_DAYS,
    quiet: waiting && daysSince >= ADMISSIONS_QUIET_DAYS,
    deadline: deadline?.trim(),
  };
}

const FIELD_QUERY = '(ux OR "user experience" OR hci OR "human-computer" OR "human computer" OR "interaction design" OR "human factors" OR "design research" OR "product design" OR "service design")';
const QUERIES = [
  `newer_than:${ADMISSIONS_LOOKBACK_DAYS}d in:sent ${FIELD_QUERY} (admission OR admissions OR "graduate program" OR "master's" OR "information session" OR "program director" OR "application" OR "program")`,
  `newer_than:${ADMISSIONS_LOOKBACK_DAYS}d (from:.edu OR from:admissions OR from:gradadmissions) ${FIELD_QUERY} -in:spam`,
];

type GmailMsg = { snippet?: string; internalDate?: string; labelIds?: string[]; payload?: { headers?: { name: string; value: string }[] } };

/** Admissions threads from Gmail, newest first. Throws ReauthRequired through accessToken when Google needs a new sign-in. */
export async function getAdmissions(today: string): Promise<AdmissionsThread[]> {
  const headers = { Authorization: `Bearer ${await accessToken()}` };
  const lists = await Promise.all(
    QUERIES.map(async (q) => {
      const r = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/threads?${new URLSearchParams({ q, maxResults: "40" })}`, { headers, cache: "no-store" });
      if (!r.ok) throw new Error(`Gmail admissions error ${r.status}`);
      return ((await r.json()).threads ?? []) as { id: string }[];
    }),
  );
  const ids = [...new Set(lists.flat().map((t) => t.id))];
  const threads = await Promise.all(
    ids.map(async (id): Promise<AdmissionsThread | null> => {
      const r = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/threads/${id}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=List-Unsubscribe`,
        { headers, cache: "no-store" },
      );
      if (!r.ok) return null;
      const msgs: AdmissionsMsg[] = (((await r.json()).messages ?? []) as GmailMsg[]).map((m) => {
        const h = (n: string) => m.payload?.headers?.find((x) => x.name.toLowerCase() === n.toLowerCase())?.value ?? "";
        return {
          from: h("From"),
          to: h("To"),
          subject: h("Subject"),
          snippet: m.snippet ?? "",
          date: new Date(Number(m.internalDate)).toISOString(),
          sent: (m.labelIds ?? []).includes("SENT"),
          bulk: Boolean(h("List-Unsubscribe")),
        };
      });
      return isAdmissionsThread(msgs) ? buildThread(id, msgs, today) : null;
    }),
  );
  return threads.filter((t): t is AdmissionsThread => t !== null).toSorted((a, b) => b.lastDate.localeCompare(a.lastDate));
}
