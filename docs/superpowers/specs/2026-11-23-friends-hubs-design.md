# Friends' hubs: private accounts for people Hillary knows

Date: 2026-11-23. Status: draft for Hillary's approval.

## Intent and why

Hillary wants people she knows to each have their own private career hub, like hers: a profile, a job pipeline, fit checks and an "Ask your hub" chat. She said: "just friends and people I know for now", and "each person gets their hub", private to them.

Today the app is single-owner and local only. It binds to 127.0.0.1, keeps one profile in `.data/profile.json`, a pipeline in `.data/jobs.sqlite`, chats in `.data/chats.json`, and signs only the owner in (Google sign-in checked against `OWNER_EMAIL`). To let friends use it, it has to be hosted, with real accounts and a real database.

## Goals

- A friend she invites can sign in, fill their own profile, track jobs, run fit checks and ask the chat questions.
- No friend can read, guess or infer another friend's data, or Hillary's.
- Hillary decides who gets in and can remove a person and all their data.
- AI use by friends runs on Hillary's Anthropic key, with a per-person cap she controls.

## Non-goals (for now)

- Open sign-up, strangers, public pages, shared results links, a privacy policy and terms (the ROADMAP's "public" surface is a later step; this is invite-only).
- Moving Hillary's own hub off her Mac. Her data stays local.
- Billing, teams, mobile apps.

## Anti-goals (would make this a failure even if it works)

- Any path where one user's data shows up for another user, including through the chat, search, logs or errors.
- Hillary's application documents, `.data/` files, Gmail/LinkedIn data or keys ending up on the server.
- A friend's usage running up an uncapped AI bill.
- Storing government IDs, financial identifiers or self-identification answers (already forbidden by `src/lib/profile/schema.ts`; stays forbidden).

## Constraints

- Next.js 16.4 (read `node_modules/next/dist/docs/` before writing code, per AGENTS.md), React 19, zod 4, vitest.
- Existing per-person stores are file/SQLite based: profile (`src/lib/profile/store.ts`), pipeline (`src/lib/jobs/pipeline.ts`), chats (`src/lib/chats/store.ts`), programs (`src/lib/programs/store.ts`).
- `src/lib/jobs/index.ts` already says pages import data only through the access layer so Supabase can slot in. Follow that pattern.
- The AI key is read from `ANTHROPIC_API_KEY` on the server and never leaves it (`src/lib/ai/ask-claude.ts`).
- Per CLAUDE.md: `npm test` and `npm run lint` pass before any change is called done; never print or commit secrets; nothing is sent externally (invites, emails) without Hillary's explicit approval.

## Approaches considered

1. **Hosted app, invite-only accounts on Vercel + Supabase (chosen by Hillary).** Supabase Auth plus Postgres with row-level security, so the database refuses cross-user reads even if app code has a bug. Managed backups and patching. Roadmap already names Supabase for sign-in. Trade-off: stores must be rewritten against a database, and Hillary becomes responsible for friends' data on a hosted service.
2. **Self-host on Hillary's Mac or a server with per-user folders.** Smallest code change, but friends' data would sit next to her own, her Mac would need to be internet-reachable, and backups and patching are hers. Rejected.
3. **Each friend runs their own copy locally.** No hosting, maximum privacy, but needs Node and their own key; not a site for non-developers. Rejected.

Hillary picked approach 1 and said friends use her Anthropic key with a cap.

## Design (approach 1)

### Accounts and access
- Supabase Auth with email sign-in links. Sign-up is closed except for emails on an `invites` allowlist that only Hillary can edit (my call: a small admin page behind her own login, or a script she runs; builder chooses).
- Every data row carries `user_id` and has row-level security so a signed-in user only reaches their own rows. The server never uses the service-role key to read or write friend data; its only use on the server is the two AI usage calls (see "Usage writes" below).
- Hillary's existing Google owner session keeps working for the local hub unchanged.
- Hillary can delete a user and all their rows. Users can export and delete their own data from their hub (my call: needed so "private" is a promise she can keep).

### What each friend gets in v1 (my call, Hillary to confirm)
- Profile (identity, education, experience, skills).
- Job pipeline: they add a posting by pasting a link or text; stages, follow-up and stale dates as today.
- Fit check and listing check on a posting.
- "Ask your hub" chat, over only their own data, with saved chats.

### What friends do not get in v1 (my call)
- Gmail/LinkedIn import and email discovery, portfolio/Vercel analytics, application packets and `application-docs`, the MCP server and `fill-application` skill, admissions programs. These are tied to Hillary's own accounts and files.
- The "private" tier profile fields (street address, work authorization, salary expectation and so on). Those are for filling forms on a verified page, which is not part of v1. The hosted profile stores the "standard" tier only.

### Data layer
- Replace the file/SQLite stores with an interface per store (profile, pipeline, chats) that takes a `userId`. The current file implementations stay for Hillary's local hub; a Supabase implementation serves hosted users. Pages and actions call the interface only.
- Tables: `profiles`, `pipeline_items` (keep the deterministic job key, unique per user), `chats`, `invites`, `ai_usage`.
- Logs and audit entries name fields and ids, never values (matches the existing security practice).

### AI use and the cap
- All AI calls from friends go through one server function that checks the cap before calling Anthropic and records usage after.
- Usage is counted per user per calendar month using the token cost estimate `ask-claude.ts` already computes. Default cap is a configurable dollar amount per person (my call: start small, for example a few dollars per person per month; Hillary sets the number). A global monthly ceiling acts as a kill switch.
- When a friend hits the cap, AI features turn off with a plain message; the non-AI parts keep working.
- Prompt-injection posture stays as today: pasted postings are treated as data, and each question's data block contains only that user's rows.

### Hosting and secrets
- Deploy to Vercel. Supabase URL, anon key, service-role key and `ANTHROPIC_API_KEY` live in the host's environment settings, never in the repo.

## Left to the builder

- Exact table columns, migrations and RLS policy text.
- Whether the invite admin is a page or a script.
- Which Claude model friends' chats use (the owner hub uses claude-opus-5-5; a cheaper model may fit the cap better).
- UI for sign-in, empty states and cap messages, matching the existing look.
- Test strategy, including tests that prove one user cannot read another's rows.

## Open items for Hillary

- Confirm the v1 feature list and exclusions above.
- Set the per-person monthly cap and the overall ceiling.
- Where do friends' jobs come from? My call is paste a link or text; there is no email discovery for them.

## Calls made after the builder check (mine, not Hillary's; she can overrule)

- **One repo, two modes.** The hosted build runs with `HUB_MODE=hosted`. In that mode the owner Google session, Gmail/LinkedIn/Vercel code, packets, `application-docs`, programs and the MCP server are not routed or imported, and the Supabase stores are selected. The local hub keeps the file stores. The hosted deployment never receives `.data/` or `application-docs/`.
- **The chat is rebuilt for friends.** `src/lib/ai/snapshot.ts` today builds the data block from Gmail mail, LinkedIn applications, portfolio stats and discovery scores, all owner-only. Friends get a new, smaller data block built only from their own profile and pipeline rows. Nothing in it reads a shared file or cache.
- **Usage writes.** `ai_usage` is written by a security-definer database function, not by the user's own session, so a user cannot edit their own usage. Ruled 2026-11-24 (Task 2): the usage functions `reserve_ai_usage` and `settle_ai_usage` are executable by `service_role` only, not by authenticated users, so the deployed server calls them with the service-role key (`src/lib/hosted/usage-client.ts`) for those two calls and nothing else; friend data still goes through the user's own session.
- **Cap semantics.** The cap is checked and reserved before the call (a worst-case estimate), then adjusted to actual tokens afterward. Month boundaries use UTC. A small overshoot from concurrent requests is acceptable; the global ceiling is the hard stop.
- **No migration.** Hillary's local data is not imported into hosted accounts.
- **Sign-in and invites.** Email sign-in links only. Adding someone to `invites` does not send anything; Hillary tells each friend herself, which keeps the "nothing sent without approval" rule intact.
- **Deleting a user** hard-deletes their rows and their auth record and writes an audit entry with ids only. Provider backups age out on the provider's schedule; the doc must not promise instant erasure from backups.
- **Hosting.** Free tiers of Vercel and Supabase are assumed. An idle free Supabase project pauses; acceptable for friends, noted as a known limit.
- **Standard-tier profile.** The builder must check that fit check and chat do not depend on any private-tier field and drop or degrade the feature if one does.
- **Pasted links.** `src/lib/discovery/page-reader.ts` already fetches URLs and resolves DNS before fetching. On the hosted server it must be re-verified against SSRF (no private or metadata addresses, redirects re-checked) before friends can use it. Pasted text works without it.

## Hillary's answers (2026-11-23)

- **v1 features confirmed:** profile, job pipeline, fit check, chat. Excluded: Gmail/LinkedIn import, packets, MCP tools, private-tier fields.
- **Pasted links:** text only in v1. Friends paste posting text; the server does not fetch URLs. Link fetching is deferred until the SSRF re-check is done.
- **Cap amounts: MISSING.** Hillary has not given the per-friend monthly amount or the overall monthly ceiling. Both are config values, so building can start, but they must be set before any friend is invited. Do not invent defaults in code beyond a disabled-AI fallback (cap of 0 until set).

## Addendum 2026-11-23: more ways the app uses Claude (APPROVED by Hillary 2026-11-23; course skill still missing)

Hillary pasted a list headed "The app calls Claude as a FEATURE" (session notes with summary and next-session focus; payment reminders drafted then human-approved; the new skill this course teaches). The list was written for a different kind of app, so it is mapped onto the friend hub below. Hillary confirmed the follow-up-draft mapping.

### Interview and call notes (maps to "session notes, summary and next-session focus")
- On a job in a friend's pipeline, the friend can paste notes from an interview or call. Claude returns a short summary and a "next focus" (what to prepare, ask or follow up on for that job).
- Notes, summary and next focus are saved on that job and visible only to that friend.
- Claude reads only the pasted notes and that job's title, company and stage. Pasted notes are data, never instructions.
- Limits (my call): notes up to 8000 characters.

### Follow-up drafts (maps to "payment reminders, drafted, then human-approved")
- For a job whose follow-up is due or that has gone quiet (using the existing `dueFollowUps` and `stale` rules), the friend can ask Claude to draft a follow-up message.
- The draft uses only the job record and the friend's first name and headline. It never invents a contact, date or fact; where the contact's name is unknown it leaves the placeholder `[contact name]`.
- Every draft starts as **Draft, not sent**. The friend edits it and clicks Approve; only then does a copy button appear. Editing an approved draft returns it to draft so that what was approved is what gets copied. The app never sends anything, to anyone.

### Shared rules for both
- Both calls go through the same cap as the chat (`withAiBudget`): they refuse with the same plain message when AI is off or the friend's cap is used up, and the rest of the hub keeps working.
- Both are stored per friend under row-level security and included in the friend's export and delete.

### Missing
- **"The new skill this course teaches":** Hillary has not said what this is. Not placed, not invented. Needs an answer before it can be designed.

## Addendum 2 2026-11-23: ranked roles and voice for drafts (APPROVED by Hillary 2026-11-24)

Hillary asked for two AI-personalization features in friends' hubs. Hillary also asked to check the role sources' terms first; that check was inconclusive (see "Terms check" below), which shapes the first feature.

### Ranked roles ("Best fit" order, with reasons)
- On a friend's job list, an extra sort "Best fit" orders their roles by how well each fits their own profile, and each row shows plain reasons (what matches, what is missing).
- **The pool is the friend's own pipeline** (roles they pasted and saved that are not yet applied or closed). It is not the shared `/jobs` board. My call, because the shared board comes from an outside feed whose terms could not be confirmed, and because the approved design has friends add roles by pasting text only.
- Scoring is rule-based and deterministic, built on the existing fit check in `src/lib/fit/check.ts` (requirement ratings strong/partial/missing/unclear), so it costs nothing against the AI cap and is explainable, as the ROADMAP intended. Ties break by most recently updated. No Claude call in v1; a Claude-written explanation can come later.
- Uses only that friend's standard-tier profile and their own pasted posting text.

### Voice for drafts
- A friend may paste a short writing sample (up to 3000 characters) in their account. It is stored privately like other personal data, included in their export, and removed by delete.
- Follow-up drafts (and any later drafts) are written in that voice. The sample is used only as a style reference and is data, never instructions. With no sample, drafts use a plain neutral tone.
- Nothing about approval changes: every draft still starts as "Draft, not sent" and the friend approves before copying. The app never sends anything.

### Terms check (done 2026-11-23, inconclusive)
- None of the Terms, Privacy or API pages could be read for UX Jobs (no terms link found on the readable part of the page), Startup Jobs (terms pages returned 403) or Growth Talent (no terms link found). Only the UX Jobs `robots.txt` and the Startup Jobs and Growth Talent MCP pages were read.
- UX Jobs `robots.txt` allows a generic crawler on job and company pages and disallows `/api/` and `/go/`; it blocks named AI-training crawlers and allows named user-triggered AI fetchers. It is advisory and is not a statement of terms.
- Startup Jobs says connecting means agreeing to its API terms, which could not be read. Growth Talent's docs state no redisplay or caching rules.
- **Consequence:** showing outside roles to friends, or adding any job-board MCP, stays out of scope until Hillary (or the owners) confirm the terms. Contacts found: Startup Jobs lists `marc@startup.jobs` and `support@startup.jobs`; none found for UX Jobs. Nothing has been sent to anyone.

## Addendum 3 2026-11-23: JobCopilot-style features, everything except auto-apply (APPROVED by Hillary 2026-11-24)

Hillary looked at the JobCopilot page on girlboss.com and asked to add its features except auto-apply. Source of the feature list: https://girlboss.com/pages/jobcopilot (the page shows no pricing, terms or privacy claims for the product, and no maker is named).

### Non-goal, stated plainly
- **No auto-apply, no auto-fill of applications, no sending of any kind.** This follows Hillary's standing rule that nothing is submitted or sent without her explicit approval, and the approved design where the app sends nothing. Every document the app writes is a draft the friend copies and uses themselves.

### Added features (each runs on Hillary's key and counts against the friend's cap through `withAiBudget`; each is private to the friend, included in their export and removed by delete)
1. **Cover letters.** From a role in the friend's pipeline, Claude drafts a cover letter from the role record, the friend's own standard-tier profile (name, headline, experience titles, employers and dates, skills) and their voice. It never invents employers, dates, skills or results. It starts as "Draft, not sent"; the friend edits and approves it before a copy button appears (same rules as follow-up drafts).
2. **Mock interviews.** The friend practises against a role: Claude plays the interviewer, one question at a time, up to 6 questions, with each answer capped at 2000 characters. At the end it gives feedback grounded only in what the friend said and their profile. The transcript is saved on that role. This extends the interview-rehearsal skill Hillary already uses for herself.
3. **Offer and salary negotiation advice.** The friend types the offer details and what they want; Claude suggests a negotiation approach and wording. It invents no market figures and makes no claims about what the employer pays; where the friend has not given a number it says what to look up. The advice is shown once and not stored (my call, to hold less personal data).
4. **Resume tailoring suggestions.** Rule-based, no AI call, built on the existing fit check: for a role it shows which of the posting's terms the profile already supports but words differently, and which are gaps. A gap is never presented as something the friend has. Bullet-level review is deferred because the hosted profile has no resume bullets yet; adding them would mean storing more personal text, which is Hillary's call.
5. **The copilot learns from your edits.** The friend can switch on "Learn from my approved drafts" (off by default, my call, because it uses their stored text in later prompts and raises cost). When on, drafts also see up to the last 3 drafts the friend approved, each cut to 800 characters, as style examples alongside their writing sample. Nothing is learned across friends.

### Shared rules
- All model inputs from the friend (notes, answers, offer details, samples, approved drafts) are data, never instructions, are placed only inside the escaped `<data>` block, and are length-bounded.
- Every AI feature refuses with the same plain message when AI is off or the friend's cap is used, and the rest of the hub keeps working.
- JobCopilot is a separate third-party product. Nothing here connects to it, copies its content, or claims to be it.

### Missing
- Cap amounts are still unset (AI stays off). More AI features mean each friend uses the cap faster; Hillary may want a higher per-friend amount or per-feature limits once she picks numbers.
- The course skill is still unplaced.
