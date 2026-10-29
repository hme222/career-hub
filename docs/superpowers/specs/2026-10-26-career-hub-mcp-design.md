# Career Hub MCP: design (revision 2)

Date: 2026-10-26. Owner and only user: Hillary Esposito. Personal use, one Mac.
Revision 2 folds in a senior-developer, senior-recruiter and senior-security review of revision 1.

## Intent

Applying for jobs is repetitive and scattered. The owner retypes the same details into every company's form and tracks roles across email, job sites and files by hand. This project adds an MCP server to the existing career hub (Next.js, port 3100) so an agent can do the repetitive work while the owner keeps every decision and every "send".

Everything the agent recommends or produces is judged through one lens: **a senior recruiter from a top-1% highest-grossing tech company**, with **Cornell Career Services' guidance on finding a job** as the baseline. The builder must read the current Cornell pages (resumes, cover letters, applications, networking, job search) and turn them into a short written checklist the tools use. Do not rely on memory.

Why this is a pipeline tool and not only a form filler: top-tier recruiters say referrals and direct outreach beat cold applications, and Cornell stresses networking for the same reason. Filling forms saves minutes; knowing what to apply to, who to contact, and when to follow up saves weeks.

## The four projects, in build order

Each gets its own plan and a short design step before it is built. Only project 1 is specified in detail.

0. **Groundwork** (before any feature): put the repo under version control with `.data/` and `.env.local` ignored; harden the local setup (see Security). The directory is not a git repository today, so a bad edit to the resume script cannot be rolled back.
1. **Profile vault, job base skeleton and form filling** (below).
2. **Email to job base.** Given a job title, search Gmail, extract matching threads (recruiter messages, applications, confirmations, alerts) into pipeline records. Read-only.
3. **Job discovery.** **Email alerts come first**: harvest posting links from recent job-alert emails. Direct site checks (Wellfound, Creative Circle, similar) come second, because scraping is fragile, bot-blocked and may breach site terms; prefer official feeds, alert emails or pages the owner opens herself.
4. **Resume tailoring.** Adapt resume and cover letter to a specific job, edited in place through `application-docs/build_application.py` (standing rule: no new versions, no duplicate files).

## Decisions made by the owner

- Biggest pain: retyping name, basic details and education for every company.
- Forms are mostly company career pages opened in her browser.
- The agent fills fields and **stops before the final submit**. She presses send.
- Resume-derived facts are seeded from the resume.
- The job base and profile live on this Mac only.
- Order of projects as above; job discovery also uses job-alert emails.
- Apply every change from the reviews below.

## Goals

- Enter personal and education data once; never retype it.
- One source of truth for facts: resume scripts and the form-filling agent read the same profile.
- The agent never guesses a missing field; it asks.
- A **pipeline-aware job base** that the hub's `/jobs` page and the MCP both read, using `src/lib/jobs/index.ts` as the seam.
- A fit check before any application is filled, so volume does not replace quality.

## Non-goals

- No auto-submit, no sending of email (Gmail stays read-only and the MCP has no send tool), no creating accounts or passwords for the owner.
- No multi-user, public visitors, sharing links or cloud sync (these stay in `ROADMAP.md`).
- No LinkedIn scraping *with a login*. (Revised 2026-10-27, see revision 3.)
- Full scoring and ranking from `ROADMAP.md`. Project 1 includes only a light, explainable fit check.
- No tool that hides values from the agent (dropped; see Data classification).

## Anti-goals (a failure even if it technically works)

- A wrong or invented detail ends up on a submitted application.
- Private data reaches a public route, a log, a commit, or a page the owner did not open.
- Untrusted text from an email or posting steers the agent into an action the owner did not ask for.
- A lookalike or scam site receives the owner's details.
- The resume drifts out of sync with the profile, or new resume or letter versions appear.

## Data classification

| Tier | Examples | Handling |
|------|----------|----------|
| Standard | name, email, phone, city, links, education and degrees, employers, dates, skills, languages | Stored in the profile. May appear in chat and be read by the agent. Already on her public resume. |
| Private | street address, graduation dates, work authorization and sponsorship, salary expectation, references | Stored locally. The agent may fill them on a verified page and may see them. Never logged, never in public routes. |
| Self-identification | veteran status, demographic, disability | The owner answers each time (no stored default). See recruiter note on veteran status. |
| Never stored | SSN or any government ID, bank or card numbers, passwords, one-time codes | The agent refuses to handle them. The owner types them herself, and only on the real employer's own site. A request for these before an offer is a scam signal. |

Revision 1 promised a tool that filled sensitive fields without the agent seeing them. That promise could not be kept, because the agent shares the browser and can read the page after the fill. It is dropped. The tiers above replace it, and the truly risky tier is kept out of the system entirely.

## Project 1 in detail

### Profile (JSON file, not a database)

A single-user profile is small. Store it as a JSON file in the git-ignored `.data/` folder, file mode 0600, with structured repeating groups for education and experience. Seed it from `build_application.py`. Owner-supplied fields start empty; the agent never invents them. A form field with no stored value is reported as "needs you" with its label. The hub exports the standard-tier facts to a JSON file that `build_application.py` reads (edited in place). The script keeps the bullet text; the profile holds facts only. Python never reads the profile store directly.

### Job base (SQLite, shared by hub and MCP)

SQLite earns its place here. Records carry pipeline fields: stage (saved, fit-checked, applied, replied, interview, offer, closed), source, posting URL and verified employer domain, contact person and relationship, referral status, date applied, next follow-up date, and notes. The existing `Job` type in `src/lib/jobs/types.ts` is the starting shape; the builder extends it. Projects 2 and 3 write into the same table. Follow-up dates surface on the dashboard so replies and nudges are not missed, because response speed matters in hiring.

### Fit check (light)

Before filling, the agent gives a short recruiter-style read: does this role match the owner's story, what is the strongest angle, what is the gap, and is there anyone in the network or on the posting who could refer her. It is advice with reasons, not a gate that blocks her.

### MCP server

A local stdio MCP server in `mcp/` (suggested: TypeScript with the official SDK), registered with Claude Code on this Mac, importing the shared database module from the hub. It exposes at least:

- read standard-tier profile fields
- list fields still missing
- update a profile field when the owner states a value in chat (standard tier only; Private and Self-identification values are entered through the local hub page, not typed into chat)
- a form-filling helper: given a form's field labels, return matching values and a list of unmatched fields
- job base read and write (create, update stage, set follow-up)
- a recruiter-lens review of the profile, with the Cornell checklist as a static file in the repo

**Matching is conservative.** Deterministic lookup (exact keys plus a small synonym map). An ambiguous label ("Name" vs "Legal name") stays unmatched and the agent asks. A blank field is better than a wrong one. Tests use saved samples of real Greenhouse, Lever and Workday forms.

### Form filling: scope and honesty

The agent fills through the owner's real Chrome, then shows a summary of what it filled and left blank, and stops. In v1 "stop before submit" is a firm written rule in the agent's instructions, and the tools cannot submit anything.

In scope: standard fields and private fields on sites that do not require creating an account. Out of scope, and the agent says so plainly: sites that force account creation (many Workday tenants), CAPTCHAs, and anything needing a password. Resume file uploads, iframe-embedded forms and multi-page wizards are known hard cases; the builder tests each before promising support. Browser autofill and extensions (such as Simplify) already cover some of this. This project's reason to exist is the link to the job base, the fit check and tailoring, so it must not duplicate what autofill does well; the builder should state where it adds value. Third-party browser extensions get broad access to every page, so the owner is not told to install one without weighing that.

### Hub UI v1

A private page behind the existing Google sign-in with an owner-email check in each route. View and edit standard and private fields, see missing fields, and see the job pipeline with follow-ups. Reuse the existing site components and styling, and read `node_modules/next/dist/docs/` before writing Next.js code (`AGENTS.md`).

## Security (senior security review)

**Biggest risk: prompt injection through untrusted text.** Emails and job postings are written by strangers and are read by an agent that holds private data and a browser. Together that is the dangerous combination: private data, untrusted content, and a way to send data out. Controls:

1. **Fill only on a page the owner opened.** The agent never navigates to a link taken from an email or posting to fill a form. The owner opens the page.
2. **Verify the domain before filling.** Compare the page's domain with the employer domain on the job record and a list of known ATS hosts. A mismatch or lookalike domain stops the fill and warns her. Job scams commonly impersonate recruiters, so this is also a recruiter protection.
3. **Separate sessions by capability.** Work that reads untrusted email or postings (projects 2 and 3) runs without form-filling access. Work that fills forms runs without reading new email content. The tool set per session is the control.
4. **Treat email and posting text as data.** Extract structured fields only; never follow instructions found in them; delimit it in prompts. The MCP has no email-send tool, so injected text cannot send mail. Quote any suspicious instruction to the owner instead of acting on it.
5. **Audit log, no values.** Log each tool call with field names and the domain, never the values. The owner can review what was filled where.

**Local exposure.**
6. Bind the hub dev server to 127.0.0.1 only (`next dev` can listen on all interfaces by default; the builder verifies and fixes). Otherwise anyone on shared Wi-Fi can reach the hub.
7. Every profile or job route checks the signed session and the owner email, rejects cross-origin requests, and uses CSRF protection on writes. A web page in another tab can call localhost, so authentication is required even on a local app.
8. The MCP is stdio only and opens no network listener.

**Secrets and data at rest.**
9. Move the Google refresh token out of plaintext `.data/google-token.json` into the macOS Keychain. Keep `.env.local` at 0600, rotate `SESSION_SECRET` to a strong random value, and never print env values in output.
10. Confirm FileVault is on. `.data/` is in Time Machine backups; note that.
11. **Gmail minimization.** `gmail.readonly` exposes the whole mailbox (banking, medical). The API cannot narrow the scope to a label, so narrow in code: run only job-related searches, store extracted fields plus message IDs, not full bodies or attachments, and never return unrelated mail to the agent.
12. **Gmail Testing-mode token expiry.** Refresh tokens for apps in Testing status expire in about 7 days, which silently breaks projects 2 and 3. The builder confirms the current rule and either moves the app to a long-lived configuration or builds a clear "re-authorize" flow with a visible warning.

**Supply chain and hygiene.**
13. Pin dependency versions, commit the lockfile, run `npm audit`, and keep the dependency list short (MCP SDK, one SQLite library or `node:sqlite`).
14. Resume `.docx` files land in `~/Downloads`; remind the owner to keep sensitive drafts out of shared folders.
15. A "purge" command deletes the profile and job data on request.

## Recruiter review (applied)

- **Veteran status:** the owner has 13 years of Army service and many large tech companies run veteran hiring programs. Self-identification is voluntary and the owner's call, so there is no default; the agent asks each time and notes that identifying can open veteran-specific programs.
- **Resume copy to fix in project 4** (flagged now so it is not forgotten): internal notes such as "(owner-reported)" and "Recall mocked; not shipped" read as drafts, not resume text; the headline "Digital Product Designer" sits above a Training Facilitator and administrative history, a narrative gap to bridge on purpose; the summary is long for one page. Tailoring edits these in place and only with her approval.
- Contacts, referral status and follow-up dates are first-class fields (see Job base).

## Constraints

- Next.js 16.4 / React 19.3 with breaking changes; follow `AGENTS.md`.
- Single user; existing sign-in is Google OAuth in testing mode with a signed session.
- Gmail access is read-only.
- Standing rule: edit resume and letter in place; no new versions.

## Left to the builder

- Library choices, schema, folder layout, test approach, exact tool names and argument shapes.
- How to read the Cornell pages and which parts become the checklist.
- Whether Keychain access is done through a small helper or a maintained library.
- Job record fields beyond the pipeline fields above.

## Calls made by the assistant (owner to check)

- Profile as a JSON file; SQLite only for the job base.
- Agent stops before submit by rule, not by tool design.
- Address and graduation dates are Private tier (the agent may see them), not hidden.
- Self-identification has no stored default.
- Hub UI v1 is view and edit plus pipeline; no analytics.
- Conservative matching with saved real-form samples as tests.
- Email alerts before site scraping for discovery.
- Groundwork step 0 (version control and local hardening) comes first.

## Revision 3 (2026-10-27): decisions and practices adopted from ai-job-search

Reviewed `ai-job-search-dev/ai-job-search` (MIT, v1.7.3). Owner decisions made that day:

- **Gmail stays on the hub's read-only path.** The career-hub MCP has no Gmail or send tool. The other project's `/gmail-sync` (which needs the claude.ai Gmail connector, whose tools include send, reply, forward and trash) is not used.
- **"Edit in place, no new versions" covers every job**, not only Mount Sinai. Tailoring (project 4) edits the existing documents; it does not create per-application copies.
- **LinkedIn discovery is allowed**, replacing the earlier no-scraping non-goal, with these limits: public job listings only, no login, no stored LinkedIn credentials or cookies, personal use, robots rules checked first, low request rate. LinkedIn's terms discourage scraping, so the owner accepts that risk (its own CLI says "personal use only"). Discovery itself is project 3.

Practices adopted (own implementations credited in `NOTICE`; their text is MIT licensed):

1. **Posting integrity guard.** Untrusted text (postings, email) is cleaned of invisible characters and scanned for instruction-shaped lines and mixed-script look-alike words before it is stored or read. Findings are advisory and quoted; nothing is silently removed except invisible characters. Text mode now; HTML mode (hidden elements, comments) arrives with projects 2 and 3, where HTML first enters the system.
2. **Deterministic job key** (company + title, ASCII slug, length-capped with a hash, numeric-id fallback for non-Latin titles) so the same posting arriving from email, an alert and a site is stored once.
3. **Follow-up and stale defaults:** an application gets a follow-up date 10 days after it is marked applied unless one is given; open applications quiet for 60 days are listed as stale.

Noted for later projects:
- **Project 3:** check robots rules before fetching a site; keep a "seen" state so repeated scrapes do not re-add jobs (the job key above is the dedupe).
- **Project 4:** a factual-grounding audit: every claim in a tailored document must trace to a fact in the profile or the master resume, and an ungrounded claim is removed. A reviewer pass after drafting.
- **CSV export, if added:** neutralize cells that start with `=`, `+`, `-` or `@`.
- **Tests as documentation:** keep status vocabulary and security rules pinned by tests (the hub already does for the matcher and verifier).

## Revision 4 (2026-10-28): "what jobs am I likely to hear back from?" (projects 2 and 3)

The owner wants to ask in chat, "what jobs are available that I'm 4/5 likely to get a call back for?" and get a short, ranked, explained answer. A senior-recruiter review of that idea changed the design as follows. Nothing here is built yet; it needs the owner's approval of the full project 2 and 3 design first.

### Target roles (owner, 2026-10-28)

Roles worth a call, in addition to Digital Product Designer:

- **UX Researcher**
- **UX Engineer**

Discovery searches all three titles (and close variants) and the score is computed per role family. Digital Product Designer is kept but is expected to score lower for senior titles, because the recent work history reads as training and administration (see Feedback 3). Which role family a job belongs to is shown next to its score.

### Named email source (owner, 2026-10-29)

The weekly email with the subject **"UX Jobs Weekly"** is a required discovery source. Project 3 matches it by subject (case-insensitive), reads it through the hub's existing read-only Gmail path, and pulls every job link from it. It is checked first for UX Researcher and UX Engineer roles. Today the hub's alert reader only matches LinkedIn, Indeed and Glassdoor links, so this email is not read yet; the link extractor must accept the newsletter's own job links (after the posting integrity guard in HTML mode) and record the newsletter as the source on each job. Each issue is read once: the job key dedupes repeats across weeks.

### Recruiter feedback adopted

1. **The score is an estimate, never a probability.** A cold application, even a strong match, usually gets a human reply well under 10% of the time (rough figure; to be replaced by the owner's own history). So a 4 must be earned and the answer says so in plain words. Scores are whole numbers with a one-line meaning, never decimals.
2. **Fit is only one input.** The score also weighs:
   - **Freshness**: the first 24 to 72 hours matter most.
   - **Applicant volume**: easy-apply and heavily shared postings are crowded within hours.
   - **Whether the job is real**: signs of a ghost or repost (long-open, reposted, no named hiring manager, no pay range) lower the score.
   - **Knockout questions**: years of experience, location, pay range, work authorization, checked against the profile.
   - **Warm path**: a referral, a known contact, or a recruiter who wrote first raises the score the most.
3. **Title and history mismatch is scored honestly.** Screens match on title and years in function. The hub states the gap per role (for example, years in UX research or front-end work shown on the resume) instead of hiding it. The healthcare and Epic training angle, and veteran hiring programs, are treated as a hypothesis for where the story fits best; the first results should be checked against what actually gets replies.
4. **Two numbers, not one:** likelihood of a reply, and how much the owner wants the job (set by her, by role family and by a short "would you be glad to get this call" tag). The list is ordered by both, so a 4 she does not want does not top the list.
5. **No false precision from no data.** Until there are enough outcomes (about 20 applications with known results), each score level is shown with a plain-words meaning only. Project 2 supplies the data: replies, interviews and rejections found in Gmail, kept as outcomes on the pipeline record.
6. **Every near miss says how to raise it**, for example "3 now; applying today or a referral from a named contact would make it a 4."
7. **Output is an action list, not a table to browse:** default shows only scores of 4 or higher; if none, the nearest 3 are shown with the reason each missed. Each entry has a next step: apply now, message this person first, or wait and skip. Quality over volume; the tool never suggests mass applying.
8. **Honesty line** appears on every answer: "This is an estimate from the signals above, not a prediction."

### Still open

- Calibration data (owner, 2026-10-29): one application sent, to Mount Sinai through a referral; no reply yet, and no other applications. That is one data point, so scores stay in plain words only and thresholds are not tuned. The follow-up date for Mount Sinai (10 days after applied) and a nudge to the referrer are the first action items.
- Which sites are searched first, and the order (email alerts first, then public listings).
- How project 4 handles three role families under the "edit in place, no new versions" rule: the single resume is edited for each application, and a role-family headline choice is an owner decision made per application.
