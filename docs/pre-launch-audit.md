# Pre-launch and persistence audit (2026-12-07)

Facts below were read from the repo, `.gitignore`, `git log` and the `.data` folder on 2026-12-07. Items marked "not checked" were not looked at.

## What is stored where

| Data | Where | In git? |
|---|---|---|
| Pipeline (jobs, stages, dates) | `.data/jobs.sqlite` (local mode) | No (`/.data/` ignored) |
| Programs, profile, profile facts, dismissed mail, chats | `.data/*.json` | No |
| Posting text cache, company boards, UX board | `.data/postings.json`, `company-boards.json`, `ux-board.json` | No |
| Last good copy of Gmail-backed cards | `.data/last-good/*.json` | No |
| Application documents (resumes, cover letters, packets) | `application-docs/` | No (ignored, 0 files tracked) |
| LinkedIn export CSVs | `data/linkedin/*.csv` | No (ignored) |
| Secrets | `.env.local` | No (`.env*` ignored) |
| MCP config | `.mcp.json` | **Yes.** Checked: `env` is empty, no secret in it. |
| Hosted mode data | Supabase (`/h/*` routes) | Not checked |

## Finding 1: personal documents are still in the public repo's history

`application-docs/` is no longer tracked (commit `d371646`, "stop tracking personal application documents"), and the working tree is clean. But 12 commits on `origin/main` touch that folder, so earlier versions of the resumes and cover letters are readable in the repository's history while it is public.

Not done, and needs the owner's decision: rewriting history (for example with `git filter-repo`) and force-pushing, or making the repo private. Anyone who already cloned or forked keeps their copy either way. Which files were in those commits was not inspected.

## Finding 2: nothing here prevents the next accidental commit

`application-docs/` and `.data/` are ignored, which is correct. No pre-commit check exists that fails if a personal file is staged. Not built.

## Before a hosted launch

- [ ] Decide on Finding 1 first.
- [ ] Confirm Supabase row-level rules limit every table to the signed-in owner. Not checked.
- [ ] Confirm `OAuth` consent screen status. The summary of earlier work says Gmail OAuth is in testing mode; refresh tokens in testing mode expire after 7 days. Not verified against Google's console.
- [ ] Run `npm test` on the Mac, including `src/lib/stores/boundary.test.ts`, which cannot run in the cloud copy.
- [ ] Confirm `SESSION_SECRET` is set (the dashboard already warns if it is not).

## Derived, never stored (from CLAUDE.md)

Follow-up due, stale, and AI allowance left. The reply rate and the funnel counts are also computed on each load from pipeline stages.
