# Answered Emails Leave "Needs an answer": Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Interview and offer emails that Hillary has answered, by replying in Gmail or by clicking Done, leave "Needs an answer" and the Today count, and come back when the company writes again.

**Architecture:** A pure rule module (`answered.ts`) decides, for each thread, whether it is open, replied or done. It works from the thread's message dates and labels and from a local Done store (`dismissed.ts`, saved in `.data/dismissed-mail.json`). `getNeedsAnswer` fetches the thread for each offer or interview email (read-only Gmail) and returns `{ open, hidden }`. The dashboard renders `open` with a Done button and `hidden` in a fold with Undo.

**Tech Stack:** Next.js 16 (App Router, Server Actions), TypeScript, Vitest 5, Gmail REST API (`gmail.readonly`).

**Spec:** `docs/superpowers/specs/2026-11-30-answered-mail-design.md`

## Global Constraints

- Gmail access stays `gmail.readonly`. Nothing is changed in Gmail.
- The Done store holds thread IDs and ISO dates only, never email text. File mode is `0o600`, and writes go to a temp file that is then renamed (same as `src/lib/programs/store.ts`).
- Every Server Action checks `isOwnerSignedIn()` first and throws `"Not authorized."` if it fails.
- If a thread can't be read, its email stays visible. A new company message must never stay hidden.
- Copy: the button says "Done". The fold label is "Hidden". Tags are "You replied" and "Marked done". The undo button says "Undo".
- Read `node_modules/next/dist/docs/` for Server Actions and `revalidatePath` before writing Task 4 (see AGENTS.md).
- Never `git add` anything under `data/`, `.data/` or `application-docs/`. Stage files by explicit path only.
- Run `npm test` and `npm run lint` before calling the work done.

## Review Focus

1. **Gmail thread fetch fails (401, 500 or network).** The email stays in "Needs an answer". Tested in Task 3.
2. **She marked an email Done, then the company wrote again.** It reappears, showing the new message. Tested in Task 1.
3. **She replied, then the company wrote again.** It reappears. Tested in Task 1.
4. **`dismissed-mail.json` is missing, empty or corrupt.** It is treated as no dismissals, and the dashboard still loads. Tested in Task 2.
5. **A forged POST to the action** (not signed in, or a `threadId` like `../x`) is rejected, and nothing is written. Tested in Task 4.

---

### Task 1: Show/hide rule (pure)

**Files:**
- Create: `src/lib/dashboard/answered.ts`
- Test: `src/lib/dashboard/answered.test.ts`

**Interfaces:**
- Produces:
  - `type ThreadMsg = { id: string; internalDate: string /* ms since epoch, as Gmail returns it */; labelIds?: string[] }`
  - `type ThreadState = { lastIncomingId: string | null; lastIncoming: string | null /* ISO */; lastSent: string | null /* ISO */ }`
  - `threadState(msgs: ThreadMsg[]): ThreadState`: a message counts as sent when its `labelIds` include `"SENT"`. Everything else is incoming.
  - `type HiddenReason = "replied" | "done"`
  - `hiddenReason(s: ThreadState, dismissedAt?: string): HiddenReason | null`. It returns `"replied"` if `lastSent > lastIncoming`, else `"done"` if `dismissedAt > lastIncoming`, else `null`. If `lastIncoming` is null, it returns `null`, which is the safe default.

- [ ] **Step 1: Write the failing tests**

```ts
const msg = (id: string, iso: string, sent = false) => ({ id, internalDate: String(Date.parse(iso)), labelIds: sent ? ["SENT"] : ["INBOX"] });

it("finds the newest incoming and newest sent message", () => {
  const s = threadState([msg("a", "2026-11-01T10:00:00Z"), msg("b", "2026-11-02T10:00:00Z", true), msg("c", "2026-11-01T12:00:00Z")]);
  expect(s).toEqual({ lastIncomingId: "c", lastIncoming: "2026-11-01T12:00:00.000Z", lastSent: "2026-11-02T10:00:00.000Z" });
});
it("hides a thread you replied to", () => {
  expect(hiddenReason(threadState([msg("a", "2026-11-01T10:00:00Z"), msg("b", "2026-11-02T10:00:00Z", true)]))).toBe("replied");
});
it("shows it again when they write after your reply", () => {
  expect(hiddenReason(threadState([msg("a", "2026-11-01T10:00:00Z"), msg("b", "2026-11-02T10:00:00Z", true), msg("c", "2026-11-03T10:00:00Z")]))).toBeNull();
});
it("hides a thread marked done, and shows it again on a newer message", () => {
  const s = threadState([msg("a", "2026-11-01T10:00:00Z")]);
  expect(hiddenReason(s, "2026-11-02T00:00:00.000Z")).toBe("done");
  const later = threadState([msg("a", "2026-11-01T10:00:00Z"), msg("c", "2026-11-03T10:00:00Z")]);
  expect(hiddenReason(later, "2026-11-02T00:00:00.000Z")).toBeNull();
});
it("prefers replied over done, and never hides a thread with no incoming mail", () => {
  const s = threadState([msg("a", "2026-11-01T10:00:00Z"), msg("b", "2026-11-02T10:00:00Z", true)]);
  expect(hiddenReason(s, "2026-11-05T00:00:00.000Z")).toBe("replied");
  expect(hiddenReason(threadState([msg("b", "2026-11-02T10:00:00Z", true)]))).toBeNull();
});
```

- [ ] **Step 2: Run `npx vitest run src/lib/dashboard/answered.test.ts`.** Expect FAIL: the module is not found.
- [ ] **Step 3: Implement `threadState` and `hiddenReason` in `answered.ts`.** Compare dates as ISO strings, which all share the same `toISOString()` format.
- [ ] **Step 4: Run the same command.** Expect PASS.
- [ ] **Step 5: Commit.** `git add src/lib/dashboard/answered.ts src/lib/dashboard/answered.test.ts && git commit -m "feat: rule for hiding answered or done job emails"`

---

### Task 2: Done store

**Files:**
- Create: `src/lib/dashboard/dismissed.ts`
- Test: `src/lib/dashboard/dismissed.test.ts`

**Interfaces:**
- Produces:
  - `type Dismissed = Record<string /* threadId */, string /* dismissedAt ISO */>`
  - `THREAD_ID = /^[0-9a-f]{6,32}$/i`, exported
  - `loadDismissed(file?: string): Promise<Dismissed>`: returns `{}` when the file is missing, unreadable, not JSON or not an object. It drops any entry whose key fails `THREAD_ID` or whose value isn't an ISO string.
  - `dismissThread(threadId: string, now: Date, file?: string): Promise<void>`: throws `"Unknown email."` when `threadId` fails `THREAD_ID`.
  - `undoDismiss(threadId: string, file?: string): Promise<void>`: same validation. Undoing an ID that isn't stored does nothing.
  - The default file is `path.join(process.cwd(), ".data", "dismissed-mail.json")`. Save with the same temp-file, rename and `0o600` steps as `programs/store.ts`.

- [ ] **Step 1: Write the failing tests** (temp file per test, as in `programs/store.test.ts`)

```ts
it("saves, undoes and keeps the file private", async () => {
  const f = await tmp();
  await dismissThread("18c2a9f0b1d2e3f4", new Date("2026-11-30T12:00:00Z"), f);
  expect(await loadDismissed(f)).toEqual({ "18c2a9f0b1d2e3f4": "2026-11-30T12:00:00.000Z" });
  expect(((await stat(f)).mode & 0o777).toString(8)).toBe("600");
  await undoDismiss("18c2a9f0b1d2e3f4", f);
  expect(await loadDismissed(f)).toEqual({});
});
it("treats a missing, empty or corrupt file as no dismissals", async () => {
  const f = await tmp();
  expect(await loadDismissed(f)).toEqual({});
  await writeFile(f, ""); expect(await loadDismissed(f)).toEqual({});
  await writeFile(f, "{not json"); expect(await loadDismissed(f)).toEqual({});
  await writeFile(f, '["x"]'); expect(await loadDismissed(f)).toEqual({});
  await writeFile(f, '{"../x":"2026-11-30T00:00:00.000Z","abcdef12":"soon"}'); expect(await loadDismissed(f)).toEqual({});
});
it("rejects a thread id that is not Gmail's", async () => {
  await expect(dismissThread("../etc", new Date(), await tmp())).rejects.toThrow("Unknown email.");
});
```

- [ ] **Step 2: Run `npx vitest run src/lib/dashboard/dismissed.test.ts`.** Expect FAIL.
- [ ] **Step 3: Implement the three functions in `dismissed.ts`.**
- [ ] **Step 4: Run the same command.** Expect PASS.
- [ ] **Step 5: Commit.** `git add src/lib/dashboard/dismissed.ts src/lib/dashboard/dismissed.test.ts && git commit -m "feat: local store for job emails marked done"`

---

### Task 3: Thread lookup and the Needs-an-answer split

**Files:**
- Modify: `src/lib/dashboard/gmail.ts`: add `threadId: string` to `MailItem`. The messages list already returns `threadId` beside `id`, so carry it through `getJobMail`.
- Modify: `src/lib/dashboard/answered.ts`
- Test: `src/lib/dashboard/answered.test.ts`
- Fix any other test fixture that builds a `MailItem` (search for `status: "interview"` and the like) by adding a `threadId`.

**Interfaces:**
- Consumes: `threadState` and `hiddenReason` (Task 1), `loadDismissed` and `Dismissed` (Task 2), `accessToken` and `MailItem` (`gmail.ts`)
- Produces:
  - `type HiddenMail = { m: MailItem; reason: HiddenReason }`
  - `type NeedsAnswer = { open: MailItem[]; hidden: HiddenMail[] }`
  - `splitNeedsAnswer(items: MailItem[], states: Map<string, ThreadState | null>, dismissed: Dismissed): NeedsAnswer` (pure). It keeps only `offer` and `interview` items and keeps one item per `threadId`, the newest. A `null` or missing state means the email stays in `open`, unchanged. For an open item with a known state, set `id = lastIncomingId` and `date = lastIncoming`, so the row links to the company's newest message. Sort both lists newest first.
  - `getNeedsAnswer(items: MailItem[], fetchImpl = fetch, dismissedFile?: string): Promise<NeedsAnswer>`. For each distinct `threadId` among offer and interview items, GET `https://gmail.googleapis.com/gmail/v1/users/me/threads/${id}?format=minimal` with a Bearer token from `accessToken()`. A non-OK response or a thrown error gives `null` for that thread. Then call `splitNeedsAnswer`.

- [ ] **Step 1: Write the failing tests**

```ts
const item = (id: string, threadId: string, date: string, status: MailStatus = "interview"): MailItem =>
  ({ id, threadId, from: "Ana <ana@acme.com>", company: "Acme", subject: "Interview", snippet: "", date, status });

it("keeps an email open when its thread could not be read", () => {
  const r = splitNeedsAnswer([item("a", "t1", "2026-11-01T10:00:00.000Z")], new Map([["t1", null]]), {});
  expect(r.open.map((m) => m.id)).toEqual(["a"]);
  expect(r.hidden).toEqual([]);
});
it("moves replied and done threads to hidden, with the reason", () => {
  const replied = threadState([msg("a", "2026-11-01T10:00:00Z"), msg("s", "2026-11-02T10:00:00Z", true)]);
  const quiet = threadState([msg("b", "2026-11-01T10:00:00Z")]);
  const r = splitNeedsAnswer(
    [item("a", "t1", "2026-11-01T10:00:00.000Z"), item("b", "t2", "2026-11-01T10:00:00.000Z", "offer")],
    new Map([["t1", replied], ["t2", quiet]]),
    { t2: "2026-11-05T00:00:00.000Z" },
  );
  expect(r.open).toEqual([]);
  expect(r.hidden.map((h) => [h.m.threadId, h.reason])).toEqual([["t1", "replied"], ["t2", "done"]]);
});
it("shows one row per thread, pointing at their newest message, and ignores other statuses", () => {
  const s = threadState([msg("a", "2026-11-01T10:00:00Z"), msg("c", "2026-11-03T10:00:00Z")]);
  const r = splitNeedsAnswer(
    [item("a", "t1", "2026-11-01T10:00:00.000Z"), item("c", "t1", "2026-11-03T10:00:00.000Z"), item("z", "t9", "2026-11-03T10:00:00.000Z", "rejected")],
    new Map([["t1", s]]), {},
  );
  expect(r.open.map((m) => [m.id, m.date])).toEqual([["c", "2026-11-03T10:00:00.000Z"]]);
});
it("getNeedsAnswer keeps the email when Gmail errors", async () => {
  vi.mock("./gmail", async (orig) => ({ ...(await orig()), accessToken: async () => "tok" }));
  const failing = vi.fn(async () => new Response("", { status: 500 }));
  const r = await getNeedsAnswer([item("a", "t1", "2026-11-01T10:00:00.000Z")], failing as typeof fetch, await tmpFile());
  expect(r.open.map((m) => m.id)).toEqual(["a"]);
  expect(failing).toHaveBeenCalledWith(expect.stringContaining("/threads/t1?format=minimal"), expect.anything());
});
```

Put the `vi.mock` at the top of the file. `tmpFile()` returns a path that doesn't exist yet in a fresh `mkdtemp` directory.

- [ ] **Step 2: Run `npx vitest run src/lib/dashboard/answered.test.ts`.** Expect FAIL on the new tests.
- [ ] **Step 3: Add `threadId` to `MailItem` and `getJobMail`. Implement `splitNeedsAnswer` and `getNeedsAnswer`.** Fetch the threads with `Promise.all`.
- [ ] **Step 4: Run `npm test`.** Expect all to PASS, including the updated fixtures.
- [ ] **Step 5: Commit.** `git add` the changed `src/lib/dashboard/*` files by explicit path, then `git commit -m "feat: drop answered job emails from Needs an answer"`

---

### Task 4: Done and Undo actions

**Files:**
- Modify: `src/app/dashboard/actions.ts`
- Test: `src/app/dashboard/actions.test.ts` (new; mock pattern from `src/app/profile/actions.test.ts`)

**Interfaces:**
- Consumes: `dismissThread` and `undoDismiss` (Task 2)
- Produces: `markMailDone(fd: FormData): Promise<void>` and `undoMailDone(fd: FormData): Promise<void>`. Each reads `threadId` from `fd`, checks the owner first, calls the store, then calls `revalidatePath("/dashboard")`. The store file path comes from `process.env.CAREER_HUB_DISMISSED_PATH` when set, so tests can use a temp file. Otherwise it uses the store's default.

- [ ] **Step 1: Write the failing tests**

```ts
it("refuses when not signed in and writes nothing", async () => {
  signedIn.mockResolvedValue(false);
  await expect(actions.markMailDone(form({ threadId: "abcdef12" }))).rejects.toThrow("Not authorized.");
  expect(await loadDismissed(file)).toEqual({});
});
it("rejects a forged thread id", async () => {
  signedIn.mockResolvedValue(true);
  await expect(actions.markMailDone(form({ threadId: "../x" }))).rejects.toThrow("Unknown email.");
});
it("marks done and undoes", async () => {
  signedIn.mockResolvedValue(true);
  await actions.markMailDone(form({ threadId: "abcdef12" }));
  expect(Object.keys(await loadDismissed(file))).toEqual(["abcdef12"]);
  await actions.undoMailDone(form({ threadId: "abcdef12" }));
  expect(await loadDismissed(file)).toEqual({});
});
```

- [ ] **Step 2: Run `npx vitest run src/app/dashboard/actions.test.ts`.** Expect FAIL.
- [ ] **Step 3: Implement both actions in `actions.ts`.**
- [ ] **Step 4: Run the same command.** Expect PASS.
In `beforeEach`, follow the profile test: make a temp `file`, run `vi.stubEnv("CAREER_HUB_DISMISSED_PATH", file)`, call `vi.resetModules()`, re-import `./actions` and `loadDismissed`, and call `signedIn.mockReset()`.

- [ ] **Step 5: Commit.** `git add src/app/dashboard/actions.ts src/app/dashboard/actions.test.ts && git commit -m "feat: Done and Undo actions for job emails"`

---

### Task 5: Dashboard wiring and UI

**Files:**
- Create: `src/app/dashboard/done-button.tsx` (client component, `useActionState` pattern from `save-button.tsx`)
- Modify: `src/app/dashboard/page.tsx`: after `mail` loads, compute `needs = mail.data ? await getNeedsAnswer(mail.data) : { open: [], hidden: [] }` and pass `needs` to `DashboardUI`.
- Modify: `src/app/dashboard/dashboard-ui.tsx`: replace the `needsYou` filter (around line 782) with `needs.open`. The Today queue's `answers` uses `needs.open.length`. The "Needs an answer" card (around line 838) renders when `needs.open.length || needs.hidden.length`.

**Interfaces:**
- Consumes: `NeedsAnswer` and `HiddenMail` (Task 3), `markMailDone` and `undoMailDone` (Task 4)
- Produces: `DoneButton({ threadId, label, undo }: { threadId: string; label: string; undo?: boolean })`. It renders a form with a hidden `threadId` and a `btn btn-ghost !px-3 !py-1 text-xs` button. The text is "Done", or "Undo" when `undo` is set. The `aria-label` is `Mark ${label} done` or `Undo done for ${label}`. While pending, the text is "Saving…".

UI inside the Needs an answer card:

```
Acme: Interview next week?   2026-11-28   [Done]
▸ Hidden (2)
    Beta: Offer details   2026-11-20   You replied
    Gamma: Phone screen   2026-11-18   Marked done  [Undo]
```

- Open rows: the existing `MailRow` content plus a `DoneButton` (`label` = `${m.company}: ${m.subject}`).
- Hidden uses the existing `Fold` with `label="Hidden"`. Each row's tag is a `badge badge-neutral` reading "You replied" or "Marked done". Only "done" rows get `<DoneButton undo />`.
- When `open` is empty and `hidden` isn't, the card shows `<Note>Nothing waiting on you.</Note>` above the fold.

- [ ] **Step 1: Build `DoneButton`. Wire `page.tsx` and `dashboard-ui.tsx` as described above.**
- [ ] **Step 2: Run `npm test` and `npm run lint`.** Expect both to pass with no errors.
- [ ] **Step 3: Check in the browser.** The dev server is on port 3100. Open `/dashboard` while signed in and confirm:
  - There are no console errors.
  - An interview email she has replied to appears under Hidden as "You replied".
  - Clicking Done moves a row into Hidden. Undo brings it back.
  - The Today count matches the number of open rows.

  Take a screenshot as proof.
- [ ] **Step 4: Commit.** `git add src/app/dashboard/done-button.tsx src/app/dashboard/page.tsx src/app/dashboard/dashboard-ui.tsx && git commit -m "feat: Done button and Hidden fold in Needs an answer"`
