This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Career Hub MCP (private)

A local MCP server that holds your profile once, tracks a job pipeline, and helps an agent fill application
forms while you keep every decision and every "send". Design: `docs/superpowers/specs/`. Plan: `docs/superpowers/plans/`.

- **First run:** `npm run seed-profile` (creates `.data/profile.json` from your resume facts), then
  `npm run export-facts` (the resume script reads that export). Enter private details at `/profile` on the hub, never in chat.
- **Register:** `.mcp.json` registers `career-hub` for this project; Claude Code asks you to approve it once.
- **Tools:** `get_profile`, `list_missing_fields`, `update_profile_field`, `review_profile`, `check_apply_page`,
  `match_form_fields`, `review_bullets`, `listing_check`, `pipeline_add`, `pipeline_update`, `pipeline_list`, `pipeline_due`, `pipeline_stale`, `fit_check`.
  None of them can submit a form, send email, or navigate a browser.
- **Filling forms:** the `fill-application` skill (`.claude/skills/fill-application/SKILL.md`) is the rulebook.
- **Practices adopted from ai-job-search** (credited in `NOTICE`): a posting integrity guard on pasted or emailed text,
  a deterministic job key so the same posting is stored once, and default follow-up (10 days) and stale (60 days) dates.
- **ATS hygiene** (from `src/content/recruiter-checklist.md`): `review_bullets` flags duty bullets and missing results,
  `fit_check` suggests the posting's wording where your profile names the same work differently, `match_form_fields`
  flags knockout questions (work rights, sponsorship, salary, notice, relocation), and `application-docs/lint_resume.py`
  runs after every resume build to catch tables, columns, text boxes, images and header/footer text.
- **Real listings and rehearsal:** `listing_check` returns apply / apply with caution / skip for a stored posting;
  `fit_check` now includes a requirement scorecard with gap markers; the `interview-rehearsal` skill
  (`.claude/skills/interview-rehearsal/SKILL.md`) runs a scored mock interview using only facts in your profile.
- **Local only:** the dev server binds to `127.0.0.1`; data lives in `.data/` (git-ignored, mode 0600).
- **Delete everything:** `npm run purge` (asks you to type PURGE).
- **Tests:** `npm test`.
- **Hosted mode:** `HUB_MODE=hosted` switches on per-user hosted storage; unset (the default) keeps the local owner hub on `.data/`. Hosted mode also reads `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `NEXT_PUBLIC_SITE_URL` (the hosted origin, used for sign-in link and callback redirects) (names only; set the values in the host's environment, never in git).
- **Hosted friends' hubs:** setup (Supabase project, migrations, environment variable names, Vercel deploy, first invite) is in `docs/hosted-setup.md`.
