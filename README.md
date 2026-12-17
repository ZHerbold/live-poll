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

More improvements, cards 19–28 on the board:

| Feature | How it works |
| --- | --- |
| **QR code** in the lobby | Drawn in the host's browser (`qrcode` package), so the code never goes to a third-party service. It opens `/?code=ABC123`, which fills in the code. |
| **Reorder questions** | ↑ and ↓ on each question in the builder swap it with its neighbor. |
| **Duplicate a quiz** | **Duplicate** on the host home page, or **Make an editable copy** on a locked quiz. Copies questions, time limits, pictures and correct answers (`src/lib/duplicate-quiz.ts`). |
| **Answer progress bar** | A white bar under the chart fills as students answer, next to "X of Y voted". |
| **Remove a student** (migration `004_remove_participants.sql`) | × next to a nickname in the lobby, or in the **people** list during a question. Their answers are deleted, their phone leaves the session, and that sign-in can't rejoin. Only the host can do it (`remove_participant()` RPC). |
| **Question pictures** (migration `005_question_images.sql`) | Optional picture per question (PNG, JPEG, GIF or WebP, up to 5 MB) with a description for screen readers. Stored in the public Storage bucket `question-images`; only hosts can upload, into their own folder. Shown on the projector, the phones, the builder and the results. |
| **True / False** | One button in the builder fills in the two choices. |
| **Full-screen projector mode** | **Full screen** hides the header and enlarges the question and bars; the host's buttons appear when the mouse is near them or they have keyboard focus. |
| **Leaderboard between questions** | After a scored answer is shown, **Show leaderboard** puts the top 10 so far on the projector; **Back to the question** returns. |
| **Quiz stats** | **How it went** on a quiz that has been run: for every question across all its sessions, the number of answers, the share who got it right, the average time, and which question was missed most (`src/lib/stats.ts`). |

Look and feel, cards 30–44 on the board (no database changes):

| Feature | How it works |
| --- | --- |
| **Smooth motion** | Only `transform` and `opacity` ever animate, so nothing makes the page reflow mid-animation. Bars slide (`--fill`) instead of growing in width. Space for pictures and the QR code is reserved before they load. Changing numbers use fixed-width digits. With "reduce motion" turned on, movement is replaced by short fades. The end-to-end test records every layout shift on all three screens and prints the total (about 0). |
| **Screen changes** | Lobby → question → next question → results crossfade with a small rise, on the projector and the phones (React `<ViewTransition>`). Vote updates don't trigger it, only a new screen does. Phone answer buttons arrive one after another. |
| **Vote pulse** | When a vote lands, that bar glows and its number gives a little bump. |
| **Countdown ring** | The seconds sit in a ring that drains continuously (one CSS animation, started part-way through to match the database clock) and turns pink for the last five seconds (`src/components/Countdown.tsx`). |
| **Podium drumroll** | 3rd rises, then 2nd, a pause, then 1st with a puff of chalk dust (`src/components/ChalkBurst.tsx`). Phones wait for the drumroll before showing "You finished 1st". |
| **Full-screen verdict on phones** | After the answer is shown, the phone fades to mint (right) or pink (wrong), with the score counting up and chalk dust for a right answer. Tap to see the question (`src/components/VerdictScreen.tsx`). A vote highlights the moment it's tapped. |
| **Phone vibration** | A short buzz on a vote, and different patterns for right and wrong (Android; iPhones don't allow it). |
| **Random nickname** | 🎲 next to the nickname box suggests names like "Cosmic Otter". The cursor moves to the nickname once the code is complete. |
| **Projector sound** | Ticks for the last five seconds, a chime when the answer is shown, applause as 1st place rises. Made in the browser (Web Audio, no sound files) and switched off with **Sound on** (`src/lib/sound.ts`). |
| **Rank arrows** | The leaderboard opens in the previous order, then rows glide to their new places with ▲/▼ showing who moved. Earlier places are kept in the host's browser. |
| **Livelier lobby** | New nicknames pop in with a wobble, and the rest glide aside when someone is removed. Phones show breathing dots while waiting. |
| **Chalk texture** | A faint grain and eraser smudges on the board, and ragged chalk ends on the bars. Drawn once; never animated. |
| **Hidden results on scored questions** | While a question with a right answer is open, the projector's bars stay empty with "?" counts, so students can't copy the crowd; "X of Y voted" still updates live. When everyone has voted, time runs out, or the host clicks **Show answer**, the bars slide out to their real lengths. Opinion polls and word clouds stay live. |
| **Whiteboard theme** | **Whiteboard** on the projector switches to a light board with darker marker colors, for bright rooms. Saved on that device, applied before the page first paints, and crossfades when switched. |

## Schema

| Table | Key fields | Notes |
| --- | --- | --- |
| `quizzes` | id, owner_id, title | `owner_id` is a Supabase Auth user (the same accounts as Corkboard). |
| `questions` | id, quiz_id, prompt, kind, choices (text[]), position, time_limit, image_path, image_alt | `kind` is `choice` (2 to 6 choices) or `open` (no choices); time limit in seconds, or null for none. Locked once the quiz has been run, so saved results stay accurate. |
| `answer_keys` | question_id, correct | The right choice. Its own table, so phones can't read it while voting. No row = opinion poll, no points. |
| `poll_sessions` | id, quiz_id, host_id, code, status (lobby/live/ended), current_question_id, question_started_at, revealed, ended_at | Students subscribe to this row to follow the host. `revealed` = the answer is showing and voting is closed. |
| `participants` | session_id, user_id, nickname | `user_id` is the student's anonymous sign-in. Nicknames are unique per session. |
| `removed_participants` | session_id, user_id | Students the host removed, so they can't rejoin. No policies: only `remove_participant()` and `join_session()` touch it. |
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

1. Use the same Supabase project as Corkboard, or a new one. In **SQL Editor**, run `supabase/migrations/001_poll.sql`, then `002_timers_points.sql`, `003_open_answers.sql`, `004_remove_participants.sql` and `005_question_images.sql`, in that order. (005 also creates the `question-images` Storage bucket.)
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
- Only the host can remove a student; the student's votes go with them and they can't rejoin or see the removed list.
- Only hosts can upload question pictures, and only into their own folder.

**Unit tests** also cover the tally, CSV and the per-question stats (`tests/stats.test.ts`).

**The end-to-end test** is the two-laptop test with three browsers:
- The host builds a quiz (trying the True / False button, and uploading a picture to Storage) and starts a session.
- Two students join with the code. A third joins and the host removes them: their phone leaves, and rejoining is refused.
- Both phones follow each question live, and each vote appears on the host's chart with no refresh (on a scored question, as a hidden "?" until the answer is shown).
- The question's picture loads on the projector and on a phone.
- The progress bar reads "1 of 2 voted", and full-screen mode turns on and off.
- When everyone has voted the answer shows by itself, with "Correct!" and points on each phone.
- The host shows the leaderboard so far and goes back.
- A refresh doesn't allow a second vote.
- The host closes voting on an opinion poll, and late votes are refused.
- On an open question, both students' answers fill the word cloud live, grouped as one word.
- The host hides an answer, it stays hidden after a reload, and it comes back with **Show hidden answers**.
- The phone shows the full-screen verdict with its score.
- On a last scored question the two students swap places, and the leaderboard shows ▲1 and ▼1.
- The podium ranks both students at the end.
- No screen's content jumped around during the run (layout shifts are recorded and printed).
- The host downloads the results as CSV, and the test reads the file.
- The saved results reopen from the host home page.
- The quiz's stats page shows both students got question 1 right.
- The run quiz is locked, and **Make an editable copy** brings every question and the right answer along.

`SHOT=<folder> npm run test:e2e` also saves screenshots of the host's screen along the way.

## How this was built

[Claude Code](https://claude.com/claude-code) (an AI coding agent, used in place of Codex) wrote the code, one milestone per commit (cards 19–28, and later cards 30–44, each landed together in one commit, at my request). Each milestone was a card on my Corkboard board, moved from To Do through In Progress to Done as the work happened. I reviewed each step, ran the Supabase setup, and tested it.

**What I changed or decided:**
- Reusing Project 1's stack, Supabase project and accounts.
- Anonymous sign-ins for students, so one vote per student is enforced by the database.
- Locking quizzes after they've been run, to keep past results accurate.
