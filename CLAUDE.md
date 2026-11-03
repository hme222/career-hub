@AGENTS.md

# Claude Code notes

- Next.js job-search hub, local only. Commands: `npm run dev` (127.0.0.1:3100), `npm run build`, `npm run lint`, `npm test`, `npm run seed-profile`, `npm run export-facts`, `npm run mcp`, `npm run purge`.
- `AGENTS.md` is generated and re-added by `next dev`; it stays the single source for the Next.js rule. Do not copy its content here.
- `ROADMAP.md` lists features that are planned and not built. Do not describe them as existing.
- Skill: `.claude/skills/fill-application`. Application documents are in `application-docs/`, app data in `data/` and `.data/`. These hold personal information: never commit or paste them elsewhere.
- Secrets are in `.env.local` and `.mcp.json`; never print or commit values.
- Do not submit any application or send anything externally without Hillary's explicit approval.
- Run `npm test` and `npm run lint` before calling a change done.
