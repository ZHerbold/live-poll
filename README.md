# Live Poll: a live classroom poll and quiz tool

ITS 252 Web Development, Final Project 2. The host runs a multiple-choice quiz on the projector. Students join on their phones with a six-character code and a nickname, and every vote shows up on the host's bar chart the moment it's cast.

- **Live site:** https://its252-live-poll.vercel.app (students start here; hosts use **Sign in**)
- **Project board:** this project was planned and tracked on my Project 1 Kanban board, [Corkboard](https://its252-kanban.vercel.app), on the board "Project 2 — Live Poll". Its Activity panel shows each card's history.
- **Stack:** Next.js 16 (App Router, client components) · Supabase (Postgres, Auth, Row Level Security, Realtime) · Vercel. This is the same stack and the **same Supabase project** as Project 1, so hosts sign in with their Corkboard account.

## Features

| Requirement | Where |
| --- | --- |
| Host logs in (reuses Project 1 auth) and creates quizzes | `src/app/login`, `src/lib/use-user.ts` (copied from Corkboard), `src/app/host/quiz/[id]/quiz-builder.tsx` |
| Starting a session makes a six-character join code | `start_session()` RPC: letters and digits without 0/O/1/I/L, retried on collision |
| Students join with code and nickname, no account | `src/app/page.tsx`: Supabase anonymous sign-in + `join_session()` RPC |
| Host moves to the next question; students' screens follow live | `advance()` RPC; students subscribe to their `poll_sessions` row (`src/app/play/[id]/play.tsx`) |
| Live bar chart of votes on the host screen | Host subscribes to `responses` inserts (`src/app/host/session/[id]/host-session.tsx`); `src/components/Bars.tsx` |
| One vote per student per question | Primary key `(session_id, question_id, participant_id)` on `responses`, plus an RLS rule that only the current question of a live session accepts votes |
| Past sessions and results are saved | Host home lists every session; ended sessions open as a results page |

Stretch goals, added after the core was done (all four from the assignment):

| Feature | How it works |
| --- | --- |
| **Timer** per question (10–60 s or none) | Countdown on the projector and every phone, synced to the database clock (`src/lib/use-countdown.ts`). The database refuses votes after the limit plus 2 seconds of grace. |
| **Correct answers and points** | The builder marks the right choice, or none for an opinion poll. When time runs out, everyone has voted, or the host clicks **Show answer**, the right bar gets a ✓ and each phone shows "Correct!" or the answer. A right answer earns 500–1000 points, more for answering fast; it's a flat 1000 with no timer. |
| **Podium** at the end | `leaderboard()` RPC; `src/components/Podium.tsx` shows 1st to 3rd on steps, then everyone else in order. Each phone shows its own place. |
| **Export results as CSV** | **Download results (CSV)** on a finished session: one row per answer, with whether it was right, seconds to answer, final score and place (`src/lib/csv.ts`). Cells starting with `= + - @` are escaped so a nickname can't run as a spreadsheet formula. |
| **Open answers and a word cloud** (migration `003_open_answers.sql`) | A question can be **Open answer**: students type up to 40 characters and the projector shows a live word cloud (`src/components/WordCloud.tsx`), with answers grouped ignoring case and spacing. Open answers aren't scored. The host can click an answer to hide it from the projector, and bring hidden answers back; this is saved in the host's browser, since phones never show the cloud. |

Choice colors match between the projector bars and the students' buttons.

## Schema

| Table | Key fields | Notes |
| --- | --- | --- |
| `quizzes` | id, owner_id, title | `owner_id` is a Supabase Auth user (the same accounts as Corkboard). |
| `questions` | id, quiz_id, prompt, kind, choices (text[]), position, time_limit | `kind` is `choice` (2 to 6 choices) or `open` (no choices); time limit in seconds, or null for none. Locked once the quiz has been run, so saved results stay accurate. |
| `answer_keys` | question_id, correct | The right choice. Its own table, so phones can't read it while voting. No row = opinion poll, no points. |
| `poll_sessions` | id, quiz_id, host_id, code, status (lobby/live/ended), current_question_id, question_started_at, revealed, ended_at | Students subscribe to this row to follow the host. `revealed` = the answer is showing and voting is closed. |
| `participants` | session_id, user_id, nickname | `user_id` is the student's anonymous sign-in. Nicknames are unique per session. |
| `responses` | session_id, question_id, participant_id, choice, answer, created_at, elapsed_ms | Primary key = one vote per student per question. A choice question takes `choice`; an open question takes `answer` (trimmed by the server, 40 characters at most). A trigger stamps the time from the database clock, for points. |

**Security (Row Level Security):**
- Hosts see only their own quizzes and sessions.
- Students can read only the question that is open right now, so they can't peek ahead.
- Students see only their own row and their own votes.
- Students can't read a correct answer until the host shows it, or set their own answer time.
- Scores count only answers that have been shown, so the scoreboard never gives an answer away.
- Anonymous students can't create quizzes.
- The browser has only the public publishable key.

## Setup

1. Use the same Supabase project as Corkboard, or a new one. In **SQL Editor**, run `supabase/migrations/001_poll.sql`, then `002_timers_points.sql`, then `003_open_answers.sql`.
2. In **Authentication → Sign In / Providers**:
   - Turn on **Allow anonymous sign-ins**, for students.
   - Turn off **Confirm email**, so hosts can sign up without the free tier's email limit.
3. Copy `.env.example` to `.env.local` and fill in the Project URL and the **publishable** key.
4. Run the app:
   ```bash
   npm install
   npm run dev          # http://localhost:3001
   ```
5. Deploy: `npx vercel --prod`, with the same two `NEXT_PUBLIC_…` variables set in Vercel.

## Tests

```bash
npm test                                                          # database rules + tally logic (real migration in PGlite)
npm run test:e2e                                                  # host + two students in three browsers, against localhost
BASE_URL=https://its252-live-poll.vercel.app npm run test:e2e     # the same test against the live site
```

**Database tests** check:
- Students can't make quizzes or read other hosts' quizzes.
- Join codes are valid and unique.
- Nicknames are unique per session.
- Students see only the current question.
- There's one vote per question, and only on the current question with a real choice.
- Ended sessions refuse votes and joins.
- Quizzes that have been run are locked.
- Only the quiz owner sets answer keys, and phones can't read them before the reveal.
- A student can't fake their answer time; votes after the timer or the reveal are refused.
- Points: fast right answers score near 1000, answers at the buzzer 500, opinion polls 0, and the leaderboard ranks everyone.
- Open questions take only a typed answer (trimmed, 40 characters at most), choice questions only a choice, and open answers score nothing.

**The end-to-end test** is the two-laptop test with three browsers:
- The host builds a quiz and starts a session.
- Two students join with the code.
- Both phones follow each question live, and each vote appears on the host's chart with no refresh.
- When everyone has voted the answer shows by itself, with "Correct!" and points on each phone.
- A refresh doesn't allow a second vote.
- The host closes voting on an opinion poll, and late votes are refused.
- On an open question, both students' answers fill the word cloud live, grouped as one word.
- The host hides an answer, it stays hidden after a reload, and it comes back with **Show hidden answers**.
- The podium ranks both students at the end.
- The host downloads the results as CSV, and the test reads the file.
- The saved results reopen from the host home page.

## How this was built

[Claude Code](https://claude.com/claude-code) (an AI coding agent, used in place of Codex) wrote the code, one milestone per commit. Each milestone was a card on my Corkboard board, moved from To Do through In Progress to Done as the work happened. I reviewed each step, ran the Supabase setup, and tested it.

**What I changed or decided:**
- Reusing Project 1's stack, Supabase project and accounts.
- Anonymous sign-ins for students, so one vote per student is enforced by the database.
- Locking quizzes after they've been run, to keep past results accurate.
