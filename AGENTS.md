<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Project: Live Poll (ITS 252 Final Project 2)

Requirements (from the assignment):
- Host logs in (reuse Project 1 auth: same Supabase project and accounts as Corkboard) and creates quizzes.
- Starting a session makes a six-character join code. Students join with code and nickname, no account.
- Host moves to the next question; students' screens follow live. Live bar chart of votes on the host screen.
- One vote per student per question. Past sessions and results are saved.

Rules:
- The schema lives in `supabase/migrations/` (001 core, 002 timers and points, 003 open answers, 004 removing students, 005 question pictures); README.md has the table summary. Change it only with a new numbered migration.
- Every table keeps Row Level Security on; students may only read the current question. No secret keys in this app.
- Live updates use Supabase Realtime subscriptions, never polling.
- Run `npm test` and `npm run typecheck` before each commit, and `npm run test:e2e` for anything touching sessions or voting.
