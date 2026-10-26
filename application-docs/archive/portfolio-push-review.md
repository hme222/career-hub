# Portfolio: what is waiting to publish (review before you push)

Repo: `~/Documents/portfolio_github/hme222.github.io` · remote `hme222/hillaryesposito.org`. I have not committed or pushed anything. All 22 test suites (167 tests) pass locally.

## 10 commits already ahead of the live site (all dated Oct 14)

1. Re-encoded the opening film sharper (1280x720 desktop, 640x360 phone).
2. Copy review: MSK portal-message framing, **the 70% figure removed**, closers, glossary terms.
3. Removed the Spanish MSK training claim that had already been cut from English.
4. Recorded your confirmation that "going black" means running out of supplies.
5. Footer: new sign-off line and "Still here? Email me."
6. Footer test updated to expect both email links.
7. Approved line edits across Home, About, and case studies (this is where the **hero changed** to "I design the workflow before the screen").
8. Spanish 90-second-tour button fits 320 to 375px rows.
9. Hand-drawn icons swapped for Lucide 1.49.0; About's repeated workaround line trimmed.
10. All Good Harvest leftovers removed.

## Uncommitted edits from this session (on top of those)

| Change | Files |
|---|---|
| MSK title: "Training Facilitator" in role chips; hero roles list says "Training Facilitator (retitled Trainer I Specialist)"; Spanish matches | `FlagshipMSK.tsx`, `mskCaseStudy.ts`, `spanishCaseStudies.ts`, one test, `ask/knowledge/en.json` |
| MSK outcomes intro: "rebuilt the learning tracks... testing them with different learner cohorts" (English and Spanish) | `FlagshipMSK.tsx`, `spanishCaseStudies.ts` |
| Grove card: competitive analysis + five-user test of the original prototype + survey (English and Spanish) | `i18n/strings.ts` |
| Knowunity card: "Selected for a Yummy Labs design sprint with Knowunity: solo, 2.5 weeks, on their brief and kit." (English and Spanish) | `i18n/strings.ts` |
| Four résumé PDFs regenerated with the new title and "learning tracks" wording | `my-app/public/assets/*.pdf`, two build scripts |
| Design notes updated with the title decision | `design-docs/case-study-stories/msk.md` |

## Not done yet

- **CPR 25%:** resolved by dropping it. The portfolio tile already says one month early with no four-month extension, which matches the resume and letter.
- **"Why Mount Sinai":** added to the letter (v16).
- **UX Woman case study.** You chose a full case study first. That is a larger separate job.
- **Check the PDFs once.** I couldn't render them here. Open the Portfolio résumé and confirm the MSK heading.

## Before you push

1. Open the site locally (`cd my-app && npm start`) and read Home, the MSK page, and the Spanish toggle.
2. Open the four PDFs in `my-app/public/assets/`.
3. Review `git diff` and commit. The repo also shows many modified files under `.agents/skills/`. Those are unrelated to the site; leave them out of your commit.
4. Push when you are ready.
