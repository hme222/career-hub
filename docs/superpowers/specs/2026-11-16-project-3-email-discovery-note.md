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

## Second meter: background fit, not "how much you want it" (2026-11-17)

Owner decision: every job shows two scores, the chance of a reply and how well her background fits. The "how much you want it" number and its prefs file are gone.

- **Chance of a reply** (1 to 5): title level, listing age, New York vs remote, health setting, years asked (from the posting text where it is read), warm path, and whether her background fits. Cold applications cap at 4; a 5 needs a referral.
- **Background fit** (1 to 5, `src/lib/discovery/fit.ts`): with the posting text, compares what the job asks for against what her resume can show: years asked, tools she has (Figma, prototyping, usability testing, interviews, accessibility, design systems, React, SQL or Tableau), healthcare setting, and things she cannot show (native iOS or Android, motion, illustration, game design, statistics). With only the title it is a weaker read and the dashboard says "from the title only".
- **Posting text** (`src/lib/discovery/postings.ts`): read from the public Greenhouse, Ashby, Workable, Lever and Workday APIs at fixed hosts, cleaned and scanned by the posting guard, capped, and cached for a week in `.data/postings.json`. Up to 24 uncached postings are fetched per load; the rest are read on later loads. About a quarter of listings use another site and stay title-only.
- Ordering: reply chance, then fit, then newest.
