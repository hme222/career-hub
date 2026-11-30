import { loadDismissed, type Dismissed } from "./dismissed";
import { accessToken, GOOGLE_TIMEOUT_MS, type MailItem, type MailStatus } from "./gmail";

/**
 * Decides whether a job email still needs an answer. An email leaves "Needs an
 * answer" when you replied in its Gmail thread after their last message, or
 * marked it Done after their last message. A newer message from them always
 * brings it back. Read-only: nothing here changes Gmail.
 */

/** One message from Gmail's threads.get (format=minimal). */
export type ThreadMsg = { id: string; internalDate: string; labelIds?: string[] };

export type ThreadState = { lastIncomingId: string | null; lastIncoming: string | null; lastSent: string | null };

export type HiddenReason = "replied" | "done";

/** Not a message from them: your unsent drafts and messages scheduled to go later. */
const NOT_SENT_YET = ["DRAFT", "SCHEDULED"];

const iso = (ms: string): string => new Date(Number(ms)).toISOString();

export function threadState(msgs: ThreadMsg[]): ThreadState {
  let lastIncomingId: string | null = null;
  let lastIncoming: string | null = null;
  let lastSent: string | null = null;
  for (const m of msgs) {
    const labels = m.labelIds ?? [];
    if (labels.some((l) => NOT_SENT_YET.includes(l))) continue;
    const date = iso(m.internalDate);
    if (labels.includes("SENT")) {
      if (!lastSent || date > lastSent) lastSent = date;
    } else if (!lastIncoming || date > lastIncoming) {
      lastIncoming = date;
      lastIncomingId = m.id;
    }
  }
  return { lastIncomingId, lastIncoming, lastSent };
}

export function hiddenReason(s: ThreadState, dismissedAt?: string): HiddenReason | null {
  if (!s.lastIncoming) return null;
  if (s.lastSent && s.lastSent > s.lastIncoming) return "replied";
  // dismissedAt is the date of the message the row showed when you clicked Done, so anything newer from them stays open.
  if (dismissedAt && dismissedAt >= s.lastIncoming) return "done";
  return null;
}

export type HiddenMail = { m: MailItem; reason: HiddenReason };
export type NeedsAnswer = { open: MailItem[]; hidden: HiddenMail[] };

const NEEDS: MailStatus[] = ["offer", "interview"];

/**
 * Offer and interview emails, one per thread, split into what still needs you
 * and what you answered or marked Done. A thread that could not be read
 * (state null or missing) stays open: showing too much beats hiding a reply.
 */
export function splitNeedsAnswer(items: MailItem[], states: Map<string, ThreadState | null>, dismissed: Dismissed): NeedsAnswer {
  const newest = new Map<string, MailItem>();
  for (const m of items) {
    if (!NEEDS.includes(m.status)) continue;
    const prev = newest.get(m.threadId);
    if (!prev || m.date > prev.date) newest.set(m.threadId, m);
  }
  const open: MailItem[] = [];
  const hidden: HiddenMail[] = [];
  for (const m of newest.values()) {
    const s = states.get(m.threadId);
    if (!s) {
      open.push(m);
      continue;
    }
    const reason = hiddenReason(s, dismissed[m.threadId]);
    if (reason) hidden.push({ m, reason });
    else open.push(s.lastIncomingId && s.lastIncoming ? { ...m, id: s.lastIncomingId, date: s.lastIncoming } : m);
  }
  const byDate = (a: { date: string }, b: { date: string }) => b.date.localeCompare(a.date);
  return { open: open.toSorted(byDate), hidden: hidden.toSorted((a, b) => byDate(a.m, b.m)) };
}

/**
 * Reads each offer or interview thread to see whether you answered. `token` is
 * the access token the page already has; without one it asks for its own. A
 * thread that fails or takes longer than `timeoutMs` stays open.
 */
export async function getNeedsAnswer(
  items: MailItem[],
  fetchImpl: typeof fetch = fetch,
  dismissedFile?: string,
  opts: { token?: string; timeoutMs?: number } = {},
): Promise<NeedsAnswer> {
  const threadIds = [...new Set(items.filter((m) => NEEDS.includes(m.status)).map((m) => m.threadId))];
  const states = new Map<string, ThreadState | null>();
  if (threadIds.length) {
    const headers = { Authorization: `Bearer ${opts.token ?? (await accessToken())}` };
    const timeoutMs = opts.timeoutMs ?? GOOGLE_TIMEOUT_MS;
    await Promise.all(
      threadIds.map(async (id) => {
        try {
          const signal = AbortSignal.timeout(timeoutMs);
          const r = await fetchImpl(`https://gmail.googleapis.com/gmail/v1/users/me/threads/${encodeURIComponent(id)}?format=minimal`, { headers, cache: "no-store", signal });
          states.set(id, r.ok ? threadState((await r.json()).messages ?? []) : null);
        } catch {
          states.set(id, null);
        }
      }),
    );
  }
  return splitNeedsAnswer(items, states, await loadDismissed(dismissedFile));
}
