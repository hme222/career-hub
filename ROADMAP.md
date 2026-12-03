# Roadmap

Planned features that are **not built yet**. Nothing here affects the current app.

**Status, 2 December 2026.** Part of items 1 and 2 already exists on the hosted surface, so the line above is no longer fully true:

- Built: `/h/jobs?sort=best-fit` ranks a signed-in person's saved roles with `rankRoles` in `src/lib/hosted/rank.ts`. The score is a whole percent from 0 to 100, computed in code from the fit scorecard, shown with reasons and gaps. There is no model call and nothing is stored.
- Not found when checked: a score on the job cards or job detail page of `/jobs`, a "Best match" sort on `/jobs`, and the public surface with shareable results.
- Rule for whatever is built next: a match score is always computed in code from structured fields. The model may explain strengths and gaps; it never produces or adjusts the number.

## 1. Job matching

Match a candidate profile against each job to estimate how well the two line up.

- Input: a candidate profile (skills, tools, experience, role preferences, work mode).
- Input: each job's requirements.
- Output: a match result per job, including *why* it matched and what's missing, not just a number.

## 2. Alignment ranking

Rank jobs by how closely they align with the candidate, so the best fits surface first.

- Show a score (or tier) on job cards and on the job detail page.
- Add "Best match" as a sort option on `/jobs`, alongside the existing filters.
- Show the reasons behind the ranking so it isn't a black box.

## 3. Private dashboard: analytics from portfolio, email, and LinkedIn

The owner view should eventually pull in signals from the owner's existing portfolio, email, and LinkedIn. The portfolio is a separate, already-built site; the hub only reads from it. What each source allows (checked October 2026; re-verify before building):

- **Portfolio visits.** Vercel's Web Analytics API went public on 18 May 2026. It returns visits and custom events grouped by route, country, referrer, and device, and authenticates with a bearer token. Plan availability is not stated in the announcement. Depends on where the portfolio is hosted; Plausible and similar tools document their own stats APIs.
- **Email.** The Gmail API can read an inbox, but `gmail.readonly` and `gmail.metadata` are *restricted* scopes: publishing requires Google's restricted-scope verification, plus a security assessment if the data is stored on a server. For a single-owner app, staying in testing mode is the likely route; the limits of that have not been confirmed.
- **LinkedIn.** There is no public API for personal profile analytics. Profile views appear only inside LinkedIn (viewer details need Premium). Post analytics are reachable only through a partner-only API or vendors that use it. Plan on manual CSV export or pasted numbers, and do not scrape.

Ideas to test, not yet decided:

- Make the numbers actionable by tying them to individual applications (a tracked portfolio link per application, and email replies that update an application's status), rather than showing totals.
- Keep all inbox-derived data behind the private sign-in only, never on public routes.

Still to decide: what email should feed the hub (recruiter replies that update status vs. open-tracking of outreach); where the portfolio is hosted; whether the public visitor surface below is still wanted.

## Two surfaces (decided)

Matching and ranking ship in two separate places that share the same job data and scoring logic.

**Private (owner only)**
- Uses the owner's own profile to rank the roles on the board.
- Behind sign-in (single user, via Supabase Auth). Nothing on it is reachable without signing in.
- The owner's profile, match scores, and any notes stay private and are never exposed on public routes.

**Public (other people)**
- A separate page where anyone can enter their own profile and see the same roles ranked for them.
- Visitors can **create an account and a saved profile**, then come back to see their matches again.
- Visitors can **share their results** with others via a link they choose to create.
- Public pages show only public job data. They never read the owner's profile or private notes, and one visitor can never see another visitor's profile.

Both surfaces call the same matching module, so the scoring behaves identically. Only the profile source and the access rules differ.

## Open questions (decide before building)

- **What exactly does a shared link show?** Recommendation: only the ranked results and match reasons, never the full profile (contact details, employer history, and so on). Sharing is opt-in, the link is unguessable, and the visitor can turn it off at any time.
- **What do visitors have to put in their profile?** Collect only what scoring needs. Every extra field is more personal data we have to protect.
- **Should public visitors see every role?** Or only roles marked public, so the owner can keep some roles private?
- **How should scoring work?** Rule-based (weighted skill/title/work-mode overlap) is simple and explainable. Semantic or AI-assisted matching handles messy wording better but is harder to explain and test. Start with rules and add more later?
- **What counts as a "match"?** Which factors matter most: skills, seniority, domain, pay, location/work mode?

## What this means for the data model

The current job data stores requirements as free-text bullet points, which is not enough to score reliably. When we define the real posting fields, capture structured data too:

- `skills` / `tools` (e.g. Figma, React, user interviews)
- `seniority` (e.g. junior, mid, senior, lead)
- `domain` (e.g. healthcare, fintech, dev tools)
- Which requirements are **must-have** vs **nice-to-have**

We'd also need a candidate profile shape and, in Supabase, tables for profiles (the owner's and visitors', each tied to its own account), saved match results, and share links.

Since visitors now store personal data, plan for this from the start:

- Row-level security so every user can only read and write their own profile and results.
- A way for visitors to **export and delete** their profile and results.
- A short privacy notice explaining what's stored and who can see it.
- Share links that use long random tokens (not sequential IDs), can be revoked, and expose only the result summary.

Because there is a private side, add a `visibility` field to jobs (public vs private) and use row-level security so the public page can only ever read public rows.

## To settle in the planning interview

Details are deliberately deferred. Topics to cover when we sit down for it:

- What goes into a candidate profile, and which fields drive the score.
- How matching should weigh skills, seniority, domain, pay, and work mode.
- Exactly what a shared results link shows and how long it lasts.
- Sign-in method for visitors (email link, Google, or both).
- What the private owner view shows that the public view doesn't.

## Notes

- Keep match logic in its own module (for example `src/lib/matching/`) so the job data layer in `src/lib/jobs/` stays unchanged.
- Show ranking as guidance ("strong match", "partial match"), not as a hard filter, so good roles are never hidden.
