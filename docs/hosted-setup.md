# Hosted friends' hubs: setup

How to stand up the invite-only hosted hub (`HUB_MODE=hosted`) on Supabase and Vercel. Design:
`docs/superpowers/specs/2026-11-23-friends-hubs-design.md`. Plan: `docs/superpowers/plans/2026-11-23-friends-hubs.md`.

Creating the Supabase project, deploying to Vercel and inviting anyone are external actions. Each one waits for
Hillary's explicit go-ahead. This doc names environment variables only; real values live in the host's settings
and in `.env.local`, never in git, chat, docs or memory.

## 1. Create the Supabase project

1. In the Supabase dashboard, create a new project for the hosted hub (separate from any dev or test project).
2. Keep the project URL, the anon key and the service-role key in the Supabase dashboard until section 5. Do not paste
   them anywhere else.

Known limit: an idle free-tier project pauses. That is acceptable for friends.

## 2. Keep sign-up invite-only, and set the Auth URLs

The app signs friends in with email links only. In **Authentication**:

- **Sign-in providers:** keep Email on (sign-in links). Turn every other provider off: phone, every OAuth
  provider and anonymous sign-ins.
- **Sign-up: keep Supabase's "Allow new users to sign up" ON.** Accounts are created on a friend's first sign-in
  link (`shouldCreateUser: true` in `src/app/sign-in/actions.ts`); `npm run hosted-admin -- invite` only adds a row
  to `invites` and does not create the account. The `enforce_invite_on_signup` trigger (`0001_hosted.sql`) rejects
  any new account whose email is not in `invites`, whatever the provider, so the trigger is the gate, and
  `requireUser()` refuses anyone whose invite is later removed. Turning the switch off would likely refuse invited
  friends too (not verified live). Verify on the first invite (section 7) that an invited email gets a link and an
  uninvited one does not.
- **URL configuration:**
  - **Site URL:** the deployed origin, for example `https://<site>` (the same value as `NEXT_PUBLIC_SITE_URL`).
  - **Redirect URLs (allow list):** add exactly `https://<site>/auth/callback`. Add nothing broader (no wildcards).

## 3. Apply the migrations

Open the SQL editor and run each file in `supabase/migrations/` in number order, one file at a time, pasting the
whole file:

1. `0001_hosted.sql` (tables, row-level security, invite gate, usage functions)
2. `0002_account_delete.sql` (after 0001)
3. `0003_job_notes.sql`
4. `0004_follow_up_drafts.sql` (after 0003: it needs the `(id, user_id)` index 0003 adds)
5. `0005_voice_samples.sql`
6. `0006_cover_letters.sql`
7. `0007_mock_interviews.sql`
8. `0008_voice_learning.sql`
9. `0009_retired_usage.sql` (after 0001: keeps a deleted account's spend in the monthly ceiling)

Each file is idempotent, so running one again is safe, with one exception: if you re-run `0001`, run
`0009` again right after it, because `0001` restores an older `reserve_ai_usage` that ignores deleted
accounts' spend. The usage functions (`reserve_ai_usage`,
`settle_ai_usage`) are executable by `service_role` only.

**Deploy order:** apply every migration *before* deploying code that reads its table. A later change follows the
same rule: new migration first, then the code.

**Row-level security tests (`npm run test:rls`) run against a dev project only.** They create and delete users
and rows in whatever project the keys point at. Keep dev and production keys in separate env files, never both in
`.env.local` at once. Set `RLS_TEST_ALLOWED_HOST` to the dev project's host, and only in the dev env file: the
suite refuses to start unless it equals the host of `NEXT_PUBLIC_SUPABASE_URL`. Never run `npm run test:rls` with
production keys loaded.

## 4. Check the deploy will not carry personal data

The deployed project must not include `.data/`, `data/`, `application-docs/`, `.mcp.json`, `.env*` or
`.superpowers/`. `.vercelignore` at the repo root excludes them (plus `.claude/`, `*.pem` and a root notes file);
`src/lib/security/vercelignore.test.ts` fails if any entry goes missing. No hosted code reads `data/` or `.data/`
(`src/app/h/imports.test.ts` fails if hosted code reaches `node:fs`).

**Deploy only with the Vercel CLI from this folder. Do not connect the Vercel project to the Git repository:**
whether `.vercelignore` applies to Git deployments is unverified here, and the repository tracks personal files:
`mount-sinai-ai-audit-and-senior-review.md` at the root, and in `application-docs/`: `README.md`,
`archive/mount-sinai-application-draft.md`, `archive/mount-sinai-pushback-review.md`,
`archive/portfolio-edit-proposals.md`, `archive/portfolio-push-review.md`, `build_accenture.py`,
`build_application.py`, `build_role_resumes.py`, `build_rtx.py` and `lint_resume.py`.

## 5. Environment variables (names only)

Set these in the Vercel project's environment settings. "Public" means Next inlines the value into the browser
bundle at build time; anything secret must never have a `NEXT_PUBLIC_` name
(`src/lib/security/public-env.test.ts` guards this).

| Name | Where | Notes |
|---|---|---|
| `HUB_MODE` | server | **Must be `hosted` on the deployed app.** Without it the proxy serves the owner routes instead of only `/h/*`, `/sign-in` and `/auth/*`. Any other non-empty value (a typo such as `Hosted`) is treated as a misconfiguration and every page returns 404. Read at request time; set it for build and runtime. |
| `NEXT_PUBLIC_SUPABASE_URL` | public | The Supabase project URL. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | public | The anon key. Safe in the browser only because every table has row-level security. |
| `NEXT_PUBLIC_SITE_URL` | public | The deployed origin (`https://<site>`). Inlined at build time, so set it before building. Sign-in link and callback redirects are built from it, never from request headers. |
| `SUPABASE_SERVICE_ROLE_KEY` | **server only** | Needed by the deployed app for the two usage calls (`reserve_ai_usage`, `settle_ai_usage`) in `src/lib/hosted/usage-client.ts`, and by `scripts/hosted-admin.ts` locally. Never read friend data with it. |
| `ANTHROPIC_API_KEY` | **server only** | Read by the Anthropic SDK in `src/lib/ai/friend-model.ts`. Never `NEXT_PUBLIC_`. |
| `AI_CAP_PER_USER_CENTS` | server only | Per-friend monthly AI allowance in cents. Default 0 means AI is off. Hillary sets the amount. |
| `AI_CEILING_CENTS` | server only | Monthly ceiling across all friends in cents, the hard stop. Default 0 means AI is off. Hillary sets the amount. |
| `SUPABASE_URL` | server only, optional | Fallback for the Supabase URL in `usage-client.ts` and the scripts when `NEXT_PUBLIC_SUPABASE_URL` is unset. Not needed when that is set. |

Read by the local owner hub or local scripts only. **Do not set these on the hosted deployment:**
`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `OWNER_EMAIL`, `SESSION_SECRET`, `APP_URL`, `CAREER_HUB_PROFILE_PATH`,
`PORTFOLIO_DIR`, `VERCEL_TOKEN`, `VERCEL_PROJECT_ID`, `VERCEL_TEAM_ID`, `VERCEL_TEAM_SLUG`,
`SEED_DEMO_ALLOWED_HOST` (demo seeding against a dev project only), `RLS_TEST_ALLOWED_HOST` (the dev project's
host, so `npm run test:rls` runs against dev only; never set it next to production keys) and `RLS_TEST_CONFIRM`
(set by `npm run test:rls`).

Before deploy, confirm the friend model id (`FRIEND_MODEL` in `src/lib/ai/friend-model.ts`) against the current
models list in the Claude docs.

## 6. Deploy to Vercel

Resolved by Task 20 (next 16.4.5, d135f0a); the build must still pass locally before each deploy.

1. Check locally first: `npm test`, `npm run lint` and `npm run build` pass.
2. Confirm section 3 is done for every migration the code uses.
3. Deploy only with the Vercel CLI from this folder (so `.vercelignore` applies; never a Git-connected deploy, see
   section 4), with the section 5 variables set.
4. After deploy, check: `/` and any owner path return 404; `/sign-in` loads; `/h` without a session redirects to
   `/sign-in`.

## 7. First invite

On Hillary's machine, with `NEXT_PUBLIC_SUPABASE_URL` (or `SUPABASE_URL`) and `SUPABASE_SERVICE_ROLE_KEY` for the
hosted project in `.env.local`:

```bash
npm run hosted-admin -- invite friend@example.com
npm run hosted-admin -- list
```

The script sends nothing. Hillary tells each friend herself, and the friend requests a sign-in link at
`/sign-in`. Other commands: `revoke`, `usage`, `delete-user` (asks for confirmation; hard-deletes the user's rows
and sign-in, and writes an id-only audit entry). Provider backups age out on Supabase's schedule, so do not promise
instant erasure from backups.

## 8. If a key leaks

If `ANTHROPIC_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY` or any other secret is ever committed, pasted into a chat or
doc, or shown in a log, treat it as compromised and rotate it at once: create a new key in the Anthropic console or
the Supabase dashboard, update the Vercel environment and `.env.local`, redeploy, then revoke the old key. Removing
it from git history afterwards does not make the old key safe again.
