# Mount Sinai application: status, audit, and open items

The one living notes file. Updated Oct 14, 2026 after reviewing every earlier note against the current resume, cover letter, and live portfolio. Older notes are in `application-docs/archive/` (draft, push-back review, edit proposals, push review). Documents: `~/Downloads/Hillary_Esposito_Mount_Sinai_Digital_Product_Designer_Resume.docx` and `..._Cover_Letter.docx`, built by `application-docs/build_application.py` (edit that, re-run it, never save copies).

## What is settled

| Item | Decision | Where it now lives |
|---|---|---|
| MSK title | Training Facilitator (retitled Trainer I Specialist), Training and Compliance Team | Resume, letter (title only), portfolio MSK page, Spanish, Ask, résumé PDFs |
| CPR result | Deadline was headed for a four-month extension; department certified a month before the original deadline. **The 25% is dropped everywhere.** | Resume, letter, portfolio MSK tile (already said this) |
| MSK usability testing | Tested the learning tracks with different learner cohorts, with the design team. No participant counts. | Resume, letter, portfolio MSK page (EN and ES) |
| "Rebuilt systems" | You rebuilt the learning tracks for the systems, not the systems | Resume, letter, portfolio, PDFs |
| Knowunity | Selected participant in a Yummy Labs design sprint with the startup Knowunity; solo, 2.5 weeks; recall mocked | Resume, letter, portfolio card |
| Grove | Competitive analysis, five-user test of the original prototype, 34-person survey; redesign in progress, retest next | Resume, letter, portfolio card |
| UX Woman | Six healthcare interviews (one participant also spoke as a patient) plus one adjacent HR interview; hypothesis that staff and patients cannot see who owns the next step; five pretotypes designed, none run | Resume, letter, new portfolio case study (live) |
| Spanish | Professional proficiency | Resume summary, letter |
| Army | Separated Jan 2026 | Resume dates "2013 - Jan 2026" |
| Why Mount Sinai | Scale, commitment to quality, community impact; cites the January 2026 Tisch Cancer Center AI clinical trial matching platform | Letter paragraph 1 |
| Publishing | 12 commits pushed to `main` on Oct 14; live site serves the UX Woman page. 0c41ff0 (UX Woman wording) was also pushed. | Repo `hme222/hillaryesposito.org` |

## AI-voice audit (current)

Fixed earlier: tagline closers, "can and can't" antithesis, generic closing offer, posting echo in the opening, filler nouns, "I use X, Y, and Z" summary, jargon ("calibrating evidence strength"). No em dashes or "not X but Y" constructions in the current text.

Still worth a read-aloud: the letter's paragraphs have a similar length and rhythm. The opening sentence ("because of Mount Sinai's scale and its commitment to quality") is the most generic line left; the cancer trial matching sentence carries the specifics.

## Open items

**Documents**
1. **Page fit (estimates, not a render).** Resume about 88% of one page (602 words). Letter about 52% of a page (312 words). Open both in Word or Pages once to confirm.
2. **Journey maps: resolved.** You have journey maps for Grove and UX Woman; both resume bullets now say so. Personas are still listed in the posting but not in the resume. Link at least one journey map from the portfolio if it is not already visible.
3. **Accessibility: resolved with the NYPL Built for NYC AI Hackathon** (from your portfolio's Weekend Dispatch). Resume now has a bullet. Confirm: date (I wrote Aug 2026 from the project files), and that "participant" is the right word. Your teammate is unnamed on the resume; your portfolio names her. Resume skills now say "accessibility (WCAG, screen readers)" from your note; tell me where you used each (hackathon, Grove, Knowunity) so you can say it in an interview.
4. **Resume MSK heading is long.** "Training Facilitator (retitled Trainer I Specialist), Training and Compliance Team | Memorial Sloan Kettering" may wrap against the date. Check how it looks.

**Portfolio**
5. **UX Woman headline: fixed and pushed** ("Six healthcare interviews, one hypothesis"), commit 0c41ff0.
6. **"No dedicated patient interviews": fixed and pushed**, same commit.
7. **UserTesting line moved to the interviews section: fixed and pushed**, same commit.
8. **Home proof strip.** Check on the live site that the 21,000+ tile still reads as scope, not impact.
9. **Résumé PDFs.** I regenerated four but could not open them. Open the Portfolio résumé and confirm the MSK heading and "learning tracks" line.
10. **Unrelated local changes.** `.agents/skills/` files in the portfolio repo show as modified and were not committed.

**Interview prep (no file change needed)**
- What changed because of your research: MSK is the filing queue pitch (built by IT and UX after you changed roles) and the CPR result; for UX Woman and Knowunity it is decisions (no shared product yet, dropping the requeue loop).
- Be ready to say what the CPR "plain language" change was and who confirmed the month-early finish.
- Salary: range is $120,000 to $180,060. Don't name a number in writing.
- Knowunity: say it was a Yummy Labs design sprint on Knowunity's real brief, recall mocked, not shipped.
- Army: separated January 2026.

## Hiring-manager interview decisions (Oct 14)

- Letter opening now leads with Epic: MyMountSinai runs on Epic and you trained MSK staff on Epic. The cancer trial matching sentence was removed (it was outside the Digital Experience team's scope).
- Letter cut to about 300 words; Knowunity and the NYPL hackathon share one sentence; Grove is on the resume only.
- UX Woman is described as a self-directed study that borrows the name. Resume heading says "self-directed".
- PM partnership example: the filing queue pitched to leadership, IT, and UX.
- Summary adds scope (21,000+ staff, seven aid stations in three countries).
- Years: Army service runs 2012 (cadet) to Jan 2026, so "13+ years of Army service" is accurate. Resume summary says "six years at Memorial Sloan Kettering and 13+ years of Army service." Portfolio Home eyebrow now says "Army veteran, MSK operations and training". All other "13+ years in healthcare" claims on the site (career-switch line, About blurb, recruiter panel, page and social meta, Ask knowledge en/es, resume PDFs and their build scripts) now say six years in a cancer center and 13+ years of Army service. Two commits (3f953e1 and the follow-up) are local and not pushed. The internal design-docs still contain the old phrase as history. `scripts/headline-visual-recruiter-audit.cjs` also expects the old hero line "design healthcare products from the workflow out", which the hero no longer uses; update it if you run that audit.
- WCAG and screen readers are stated only on the NYPL hackathon and Grove bullets.

## Second hiring-manager interview (Oct 14)

- Journey maps and personas: leave as is, no link added.
- Knowunity: keep the brief's targets (25% activation, 70% completion) as written ("against the brief's targets").
- Timeline: resume credentials now say the Noble Desktop bootcamps were full-time after Army deployment. **Check this reads true for all three bootcamps.** The in-progress Claude AI software engineering course is not on the resume (answer it in the interview); it is not a finished credential and the role is not an engineering role.
- Top third order: MSK first.
- Letter opening: leads with the Epic point; scale and quality moved to the second sentence.
- Letter: one light AI line added ("I use AI-assisted tools to prototype quickly, and I treat their output as a hypothesis to test").
- Availability: not stated in the letter.

## Recruiter and IT-manager interview (Oct 14)

Applied to the resume (and the UX Woman page where noted):
- UX Woman: resume heading now "Independent Healthcare UX Study (self-directed)", no quoted name. Letter and portfolio still say UX Woman.
- Accessibility named as "WCAG 2.2 AA, VoiceOver" (skills, NYPL and Grove bullets). Be ready to say what you tested with VoiceOver versus designed for.
- Data handling: "No PHI collected; participants anonymized." on the resume bullet and on the UX Woman page (English and Spanish; committed locally as e818010, not pushed).
- Keywords: "product owners" (filing queue pitch), "stakeholders" (summary, UX Woman), "service design" (MSK bullet), "personas" (now backed by the Grove and Knowunity bullets).
- Tools tied to projects: Mural, Jira, Confluence (MSK learning tracks); UserTesting and FigJam (UX Woman); Figma (Knowunity flow, Grove). Hackathon was not tagged with Figma.
- Epic: "Epic (instructor and end-user workflows)". Say you taught it and did not configure it.
- Salary answer: within the posted range, flexible; ask about level first.
- Page fit estimate: resume about 93% of one page (634 words). That is tight; open it in Word. If it spills, cut "Designed in Figma." and the UserTesting/FigJam sentence first.

LinkedIn (you will update it; checklist so it matches the resume):
- Headline: Digital Product Designer | Healthcare UX Research and Service Design
- MSK: "Training Facilitator (retitled Trainer I Specialist)", Training and Compliance Team, 2022 to 2024; "Administrative Assistant / Office Coordinator", 2018 to 2022
- Army: Commissioned Officer, Medical Logistics, NJ Army National Guard, 2013 to Jan 2026
- Projects section: Yummy Labs x Knowunity design sprint, NYPL Built for NYC AI Hackathon, Grove, UX Woman self-directed study
- Skills: Figma, FigJam, Mural, UserTesting, Jira, Confluence, service blueprints, journey maps, accessibility
- Education and credentials: same as resume; no claim of an MSK "UX Research" title
- About (paste and adjust): "Digital product designer with six years at Memorial Sloan Kettering and 13+ years of Army service. I map how care work actually gets done, find where it stalls, and test fixes with the people doing it and the stakeholders who own them. At MSK I mapped a four-department paper filing detour in a service blueprint and pitched the digital filing queue that IT and UX later built, rewrote CPR certification material in plain language, and rebuilt the learning tracks for Epic, HIPAA, and compliance. Now I'm running a self-directed healthcare UX study: six interviews, one hypothesis about who owns the next step. Professional proficiency in Spanish. Open to hybrid roles in New York."

## Case-study ranking for this role (hiring-manager lens, Oct 14)

1. **MSK** (filing queue, blueprint, CPR, learning tracks): healthcare setting, service blueprint, influence story. Risk: rebuilt from memory; results not solely yours.
2. **UX Woman**: closest to the research duties. Risk: no pretotype run, no dedicated patient interviews, no outcome yet.
3. **Medical logistics**: strongest service-design-with-numbers (85%, 60%, 15%, all owner-reported). Risk: military, not digital; resume uses only the 85%.
4. **NYPL hackathon / Weekend Dispatch**: best accessibility evidence. Risk: weekend build, not a case study page.
5. **Grove**: rigorous method (5-user test, 34-person survey) and AI-trust design. Risk: plant app; competitive analysis, personas, and journey map are not on the page.
6. **Knowunity**: voice, failure paths, badge. Risk: AI wrote most of the code; mocked; no research evidence on the page.
7. **Mobbin**: documentation and taxonomy; least relevant.

Found while re-reading:
- Grove page's "next case study" band still says "seven interviews" (RisoGrove.tsx ~582). UX Woman now says six healthcare interviews.
- Knowunity page says 43 routes; resume says 44 (the repo has 44 page files, one is a redirect). Align the resume to 43.
- Knowunity page lists "Yummy Labs Design Sprint Badge · reviewed by Knowunity" as the outcome; the resume omits it.
- Knowunity page says Claude Code wrote most of the code from your specs; the resume says "made a 44-route prototype." Say "directed" in the interview.
- Knowunity page shows no personas, but the resume says you built them.
- Logistics page has 60% less spend and 15% efficiency (owner-reported) that the resume leaves out.

## Reorder for this role (Oct 14)

- Resume Selected Projects now: NYPL hackathon (accessibility), Grove (research method), Knowunity.
- Letter: NYPL sentence before Knowunity; closing now points to the MSK and UX Woman case studies at hillaryesposito.org.
- Portfolio Home order: MSK, UX Woman, Medical logistics, Grove, Knowunity (committed locally as a new commit, **not pushed**). Recruiter panel lists UX Woman second.
- Not done: promoting the Weekend Dispatch (NYPL) into the numbered list. It stays below the cards. The panel's "Currently freelancing" line is unchanged; check it is still true.
- Page-fit estimates: resume about 94% (652 words), letter about 56% (353 words).

## Positioning for this role (Oct 14; built only from this conversation, no AIRR material)

**Pattern, with evidence**
1. Staff-facing work where ownership and handoffs break: MSK (four-department paper filing detour, no return signal), Logistics (seven ways of asking, invisible order status), UX Woman ("who owns the next step").
2. "Find the step that should not exist": stated in the Logistics page and the MSK closing line.
3. Evidence kept honest in public: owner-reported tags, stated limits on MSK, Logistics, Grove, UX Woman, Knowunity.
4. A builder thread: Grove, Knowunity, NYPL hackathon; AI-assisted prototyping; an AI software engineering course in progress.

**Tension for this role:** the posting asks for research, strategy, and service design on vendor software, "less on application UX/UI design." Leading as a researcher and service designer fits it and uses your strongest proof, at the cost of quieter AI and builder range. Leading with AI adoption or with building each answers a question the posting did not ask.

**Decision (your instruction: use this chat only; you asked which gives the best chance, so this is the recommendation adopted unless you change it):**
- Lead with **researcher and service designer for health systems** in the resume, letter, LinkedIn, and portfolio order.
- Builder thread stays **low-volume supporting range**: NYPL (accessibility is a named duty), Grove as one research-method line, Knowunity as a clause, one AI-assisted prototyping line; do not lead with the AI course.
- This decision is for the Mount Sinai role only. The portfolio's existing `design-docs/briefs/positioning.md` is untouched.

## Recruiting-scanner (ATS) pass (Oct 14)

Applied: user research (qualitative and quantitative), journey maps and touchpoints, design systems and processes, human-centered design (summary and skills); "providers and staff" on the UX Woman bullet; "clinical" restored in the 21,000+ line; Storybook component catalog on the Knowunity bullet. Structure: MSK heading simplified to "Training Facilitator | Memorial Sloan Kettering Cancer Center" with the retitle moved into the first bullet; section names now "Projects" and "Military Experience"; Knowunity dates "Sep 2026 - Oct 2026". Not added (not claimed): Product Managers, vendor platforms. Page-fit estimate after changes: see latest number in chat; margins tightened to 0.65in sides and 0.4in top and bottom to keep one page.

## Privacy note

Interviewee names (Mario, Shawn, Michaela, Remy, Saranya, Natasha) appear only in your private project folders, never in the resume, letter, or portfolio. Keep it that way unless a participant approves.
