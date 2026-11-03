# Recruiter checklist

The lens for everything the career hub recommends: a senior recruiter from a top-1% highest-grossing
tech company, with Cornell Career Services' guidance as the baseline.

## Source and limits (read this first)

Retrieved 2026-10-26. Cornell's pages could not be fetched directly (the fetch tool rejected the
site's certificate and the browser pane refused the navigation), so the Cornell items below come from
search-engine summaries of these pages, not from reading the pages themselves:

- https://scl.cornell.edu/get-involved/career-services/resumes-and-interview-prep
- https://scl.cornell.edu/get-involved/career-services/networking/networking-step-step
- https://scl.cornell.edu/get-involved/career-services/resources/workshop-requests
- https://scl.cornell.edu/get-involved/career-services/jobs-and-internships/finding-positions

The detailed Career Development Toolkit sits behind Cornell's login. Anything not marked **Cornell**
below is the assistant's recruiter-lens judgment, not Cornell's words. Replace this file's Cornell
section with a live read when access works.

## Cornell (from search summaries)

- **Tailor every resume to the job description.** Customizing it conveys you have the knowledge,
  skills and experience for that specific job.
- **Prepare more than one version** of resume and cover letter to target employers' needs.
  *Tension with the owner's standing rule "edit in place, no new versions": project 4 must reconcile
  this, for example by editing the one file per application and keeping the history in version control.*
- **Show transferable skills** when experience is not a direct match.
- **Turn experience into bullets that show skills employers want, and describe impact** in each role.
- **Use action verbs** (the Toolkit provides lists).
- **Networking:** set goals before reaching out, prepare questions, send a thank-you after each
  conversation, and keep in touch over time.
- **Informational interviews** with alumni and professionals are encouraged.

## Recruiter lens (assistant's judgment)

- Referrals and direct contact beat cold applications; every job record should have a contact or a
  "find a connection" next step.
- Headline names the role being sought; the newest job title should not contradict it without a bridge line.
- Links are https and resolve; phone is a normal 10-digit number; email is name-based.
- First screen is seconds long: the top third of the resume carries the headline, summary and strongest result.
- Numbers and outcomes over duties. Mark anything self-reported honestly in conversation, but keep draft
  notes (such as "owner-reported") out of the resume text itself.
- Follow up on a set date; response speed matters.
- Apply selectively: a fit check before an application beats volume.

## ATS reality (from a general career newsletter, 2026-11-03; hygiene, not research)

- A system stores and ranks applications; it does not usually bin a resume for its font. What does
  knock people out is fixable:
  - **Knockout questions** on the form (work rights, notice, salary) can screen an application out
    automatically. Answer accurately.
  - **Not matching the job description.** Use the posting's wording where it truthfully matches the work.
  - **Layouts the system cannot read:** two columns, text boxes, text inside graphics.
  - **Duties instead of results.** Nothing for a recruiter to search for.
- **Bullet formula:** Accomplished [X] as measured by [Y] by doing [Z]. X is the result, Y the number that
  proves it, Z what you did. Never invent the number (formula credit: Sabrina Ramonov, as relayed by the newsletter).

## Real listings and requirement scorecards (from Cindy Zhu's free guides, retrieved 2026-11-03; her judgment, not research)

- **Ghost-job signals:** vague duties, evergreen wording ("talent pool", "future openings"), no salary range, no
  named team or reporting line, a listing open or reposted for months. It is a judgment from wording, so the
  owner still reads the real posting on the employer's site before applying.
- **Scorecard:** sort each requirement into knockout details, qualifications, skills, or traits; separate
  required from preferred; rate the profile Strong, Partial, Missing, or unclear. Mark proof you lack as a gap.
  A keyword is not evidence.
- **Rehearse against the same gaps:** a mock interview should press on the weak scorecard rows and never
  inflate a score or invent experience.

## How the code uses this

- `src/lib/profile/review.ts` applies the contact, link, name and headline rules.
- `src/lib/fit/check.ts` applies tailoring, transferable skills, the referral prompt, and posting-wording hints.
- `src/lib/profile/bullets.ts` applies the results-over-duties rule and the bullet formula (`review_bullets`).
- `src/lib/profile/match.ts` (`knockoutLabels`) flags knockout questions on forms.
- `src/lib/fit/listing.ts` (`listing_check`) applies the ghost-job signals; `fit_check` also returns the requirement scorecard.
- `.claude/skills/interview-rehearsal/SKILL.md` runs the mock interview against those gaps.
- `application-docs/lint_resume.py` checks resumes for layouts an applicant tracking system may not read.
