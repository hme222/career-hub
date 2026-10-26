# Portfolio edit proposals (nothing applied yet)

Source: `~/Documents/portfolio_github/hme222.github.io/my-app/src`. Written in the site's own voice-spec register (first person, 3 to 24 words, claims name the project, contribution, output, and limitation; outcome numbers keep initiative-level attribution).

## First, what the live site is missing

The live site (hillaryesposito.org, read Oct 14) is **older than your repo**. The repo is 10 commits ahead of `origin/main`, and those commits already fix several items from the push-back review: the 70% CPR figure is gone, the CPR card now leads with "1 month early," and the 20% and ~$1M are labeled as initiative result and projection. Pushing and deploying is your call; I haven't touched git.

## Needs your answer before I edit

1. **Title.** `data/mskCaseStudy.ts:426`, `FlagshipMSK.tsx:69,240`, `ask/knowledge/en.json:690,2772,2783` and one test (`FlagshipCaseStudies.a11y.test.tsx:135`) all say **Trainer I Specialist** (January 2022 to July 2024). You told me **Training Facilitator** matches your HR record. Which is the HR title? If it is Training Facilitator, I change all of these. If HR says Trainer I Specialist and Training Facilitator is your working title, the resume should say "Trainer I Specialist (Training Facilitator)."
2. **The 25%.** If it measured the time to finish the CPR project, I'd add it to the first MSK metric tile (below). What was the before and after, in weeks or months?
3. **"Solo 2.5-week sprint"** on the Knowunity card. Resume says selected participant at a Yummy Labs sprint. Keep "solo" if you worked alone on the design, and add Yummy Labs next to it. OK?

## Proposed edits

| # | File and line | Now | Proposed |
|---|---|---|---|
| 1 | `FlagshipMSK.tsx` ~418 (`intro=`) | "...rewrote clinician certification material, and rebuilt administrative onboarding with the design team." | "...rewrote clinician certification material, and rebuilt the learning tracks for administrative onboarding with the design team, testing them with different learner cohorts." |
| 2 | `FlagshipMSK.tsx` ~428 (metric "Led") | "1 month early: the whole department certified before the original deadline, with no 4-month extension" | If you confirm: "1 month early, 25% less time: the whole department certified before the original deadline, with no 4-month extension" |
| 3 | `strings.ts:89` (`home.riso.groveDesc`) | "My 34-person survey narrowed eleven proposed features to three. The redesign is in progress; the retest comes next." | "A competitive analysis, a five-user test of the original prototype, and a 34-person survey narrowed eleven features to three. The redesign is in progress; the retest comes next." |
| 4 | `strings.ts:95` (`home.riso.knowunityDesc`) | "...Solo 2.5-week sprint on Knowunity's brief and kit; recall mocked, not shipped." | "...Selected for a Yummy Labs design sprint with Knowunity. Solo 2.5-week sprint on their brief and kit; recall mocked, not shipped." |
| 5 | `strings.ts:171` (`home.proj.knowunity.subtitle`) | "Knowunity · Design sprint · Interactive mobile prototype" | "Yummy Labs × Knowunity · Design sprint · Interactive mobile prototype" |
| 6 | Title lines in item "Needs your answer" 1 | see above | after you answer |

**Each English change needs the Spanish string** (`strings.ts` ES block, `data/spanishCaseStudies.ts`) **and the Ask knowledge base** (`ask/knowledge/en.json`, plus its Spanish pair if one exists), or the site will say two different things. I will update all of them together, then run the repo's tests and `npm run check:registry`.

## Bigger addition: UX Woman

It is your best match for this posting and has no presence on the site. Proposed home "Selected work" card, in voice-spec register:

- **Subtitle:** UX Woman · Independent healthcare UX research
- **Title:** Six interviews. No shared problem yet.
- **Description:** "I interviewed six healthcare professionals about care that waits on approval. Staff and patients can't see who owns the next step. That is a hypothesis; I'm reconstructing real cases before I design."
- **Status tag:** Active · Research phase

This needs a new case-study page or a home row, which per the repo's rules means checking `design-docs/design-system/registry.md` for an existing component first. I would do that as a separate step.

## Order I'd do it in

1. You answer the three questions.
2. I apply edits 1 to 5 across English, Spanish, and Ask knowledge, and run tests.
3. You decide whether to push the 10 pending commits.
4. Separate pass: UX Woman card.
