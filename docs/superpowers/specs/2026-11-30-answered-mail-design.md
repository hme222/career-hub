# Answered emails leave "Needs an answer": design

Date: 2026-11-30 · Size: small change

## Why

Emails Hillary has already answered keep showing in **Needs an answer** and keep counting toward **Today**. The cause: `getJobMail` (`src/lib/dashboard/gmail.ts`) checks each email on its own and never checks whether she replied in its thread.

## Goals

- An interview request or offer she has replied to in Gmail leaves Needs an answer and the Today count without her doing anything.
- A **Done** button on each email in Needs an answer, for emails she answered some other way (phone, scheduling link, another address).
- If the company writes again in that thread, the email comes back, whether it was answered or dismissed.

## Non-goals

- No changes in Gmail. Access stays `gmail.readonly`, so she doesn't have to sign in again.
- No Done button on other cards (Replies from email, Top picks, Admissions) for now. Replies from email stays a full record.

## Anti-goals

- A new reply from a company must never stay hidden.

## Approaches

- **A. Automatic only:** check the thread for a later sent message. Fixes the cause but misses answers sent outside Gmail.
- **B. Done button only:** hide by hand, saved on this Mac. Covers everything but adds a chore.
- **C. Both (chosen):** automatic check, with Done as a fallback. Hillary picked this.

## Design

1. **Thread check.** `MailItem` gets a `threadId`. For offer and interview items only (usually a handful), fetch `threads/{id}?format=minimal`, then record:
   - `answered`: a message with the `SENT` label is dated after the email.
   - `lastIncoming`: the date of the newest message in the thread that she didn't send.

   The Needs an answer item uses the newest incoming message in the thread, so a follow-up from the company shows instead of the old email.
2. **Done store.** `.data/dismissed-mail.json` maps `threadId` to `dismissedAt`. It is written by a server action that checks the owner session first, like `addToPipeline`. It holds IDs and dates only, never email text.
3. **Rule** (a pure function, unit tested): show the email if it isn't answered and isn't dismissed. Answered means the last sent message is after `lastIncoming`. Dismissed means `dismissedAt` is after `lastIncoming`.
4. **UI.** Needs an answer rows get a small **Done** button. Under the list, a "Hidden (N)" fold lists answered and dismissed emails, each tagged "You replied" or "Marked done". Dismissed ones get **Undo**. The Today count uses the same filtered list.
5. **Failure.** If a thread fetch fails, the email stays visible, because it is safer to show too much than to hide a reply.

## Left to the builder (my calls)

- File and function names, and exactly where the thread check lives (`gmail.ts` or a small new module).
- Button styling, using the existing glass, badge and muted tokens.
- Tests: the rule function, the store's read/write/undo, and that the server action refuses a caller who isn't signed in.
