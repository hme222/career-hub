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

const iso = (ms: string): string => new Date(Number(ms)).toISOString();

export function threadState(msgs: ThreadMsg[]): ThreadState {
  let lastIncomingId: string | null = null;
  let lastIncoming: string | null = null;
  let lastSent: string | null = null;
  for (const m of msgs) {
    const date = iso(m.internalDate);
    if ((m.labelIds ?? []).includes("SENT")) {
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
  if (dismissedAt && dismissedAt > s.lastIncoming) return "done";
  return null;
}
