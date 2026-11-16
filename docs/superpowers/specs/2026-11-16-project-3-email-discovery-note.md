# Project 3, first slice built (2026-11-16)

Owner said "do project 3". Built only the email-source slice from Revision 4; the scoring, the MCP tools and direct site checks are not built.

- Sources read (read-only Gmail path): the "UX Jobs Weekly" newsletter (latest 2 issues, 21 days), Wellfound "New jobs" emails (30 days), and the existing LinkedIn/Indeed/Glassdoor alerts (30 days).
- Parsers are pure functions in `src/lib/discovery/parse.ts`. UX Jobs Weekly lists raw job links as text under location hashtag lines; Wellfound uses tracking redirects ("Learn More"), shown as-is and never fetched.
- Filters: role family (UX Researcher, UX Engineer, Digital Product Designer) by title; New York City or remote US; directors, VPs, principals, staff, interns and new-grad roles excluded. These lists are a first guess for the owner to adjust.
- Posting guard, HTML mode: comments and visually hidden elements are dropped before parsing; any listing whose text trips the guard is counted and hidden, never shown.
- Dedupe by job key across issues and sources.
- Shown on the dashboard as "New jobs to look at", grouped by role family. Nothing is written to the pipeline.

Not built: reply-likelihood score and the "how much you want it" number; the chat question; Wellfound or LinkedIn site checks; a persistent "seen" state; adding a listing to the pipeline from the dashboard.

## Scoring built (2026-11-16)

`src/lib/discovery/score.ts` gives each listing a 1 to 5 reply-likelihood estimate and the dashboard shows a second number, how much the owner wants the role family (default 3, set in `.data/discovery-prefs.json`). Signals: seniority of the title, listing age, New York vs remote (a proxy for applicant volume), health setting, years asked (Wellfound only), a referral or contact in the pipeline. A cold listing is capped at 4; a 5 needs a warm path. Weights start at 0 and are a first guess. Today none of the 105 listings reaches 4, so the card shows the nearest 3s with a "to raise it" line, as the spec says. The card carries the honesty line. Not signals yet (no data): real applicant counts, repost or ghost-job signs, knockout questions beyond years, pay range against a target.

Mail from Mercor (the owner works there part-time) is never shown as a to-do.

## Calibration data correction (2026-11-16)

Earlier notes said the owner had sent one application (Mount Sinai). LinkedIn's data export shows **109 applications on LinkedIn since 2017, 32 of them in 2026** (17 in March, then 3, 1, 7, 3, 1 through August; one in the last 90 days). The export has no replies or outcomes, so these are effort data, not calibration data: the score is still uncalibrated. Outcomes would have to come from Gmail confirmations and replies, or from the owner. `npm run import-linkedin -- <zip>` keeps only date, company and title in `.data/linkedin-applications.json`; the export's messages, contacts and screening answers are never read or copied.
