@AGENTS.md

# Claude Code notes

- Next.js job-search hub, local by default with a hosted mode (see the `HUB_MODE=hosted` line below). Commands: `npm run dev` (127.0.0.1:3100), `npm run build`, `npm run lint`, `npm test`, `npm run seed-profile`, `npm run export-facts`, `npm run mcp`, `npm run purge`.
- `AGENTS.md` is generated and re-added by `next dev`; it stays the single source for the Next.js rule. Do not copy its content here.
- `ROADMAP.md` lists features that are planned and not built. Do not describe them as existing.
- Skill: `.claude/skills/fill-application`. Application documents are in `application-docs/`, app data in `data/` and `.data/`. These hold personal information: never commit or paste them elsewhere.
- Secrets are in `.env.local` and `.mcp.json`; never print or commit values.
- Do not submit any application or send anything externally without Hillary's explicit approval.
- Run `npm test` and `npm run lint` before calling a change done.
- `HUB_MODE=hosted` serves only `/h/*`, `/sign-in` and `/auth/*` (setup: `docs/hosted-setup.md`).
- The Claude call lives only in server code (`src/lib/ai/`, reached through Server Actions), and the API key never goes to the browser.
- "Follow-up due", "stale" and AI allowance left are always derived and never stored.
- Drafts (follow-ups, cover letters) are drafted only, and nothing is ever sent automatically.
