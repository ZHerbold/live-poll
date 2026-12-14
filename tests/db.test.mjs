// Runs the real poll migration in PGlite (in-process Postgres) and checks the rules a live class depends on.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const db = new PGlite();
await db.exec(await readFile(new URL('./supabase-stub.sql', import.meta.url), 'utf8'));
for (const m of ['001_poll.sql', '002_timers_points.sql', '003_open_answers.sql', '004_remove_participants.sql', '005_question_images.sql'])
  await db.exec(await readFile(new URL(`../supabase/migrations/${m}`, import.meta.url), 'utf8'));

const newUser = async (email = null) =>
  (await db.query(`insert into auth.users (email) values ($1) returning id`, [email])).rows[0].id;

// Run one query as a signed-in user (host) or an anonymous student, with Row Level Security applied.
async function as(user, sql, params = []) {
  const claims = JSON.stringify({sub: user.id, is_anonymous: user.anonymous});
  await db.exec(`select set_config('request.jwt.claim.sub', '${user.id}', false),
                        set_config('request.jwt.claims', '${claims}', false); set role authenticated;`);
  try { return (await db.query(sql, params)).rows; }
  finally { await db.exec('reset role'); }
}

const host = {id: await newUser('teacher@example.com'), anonymous: false};
const otherHost = {id: await newUser('other@example.com'), anonymous: false};
const sam = {id: await newUser(), anonymous: true};
const kim = {id: await newUser(), anonymous: true};
const stranger = {id: await newUser(), anonymous: true};

const quiz = (await as(host, `insert into public.quizzes (title) values ('Week 15 check-in') returning id`))[0].id;
const [q1, q2] = (await as(host, `insert into public.questions (quiz_id, prompt, choices, position) values
  ($1, 'Favorite stack?', '{Supabase,Firebase}', 0),
  ($1, 'Ready for the demo?', '{Yes,Almost,No}', 1) returning id`, [quiz])).map(r => r.id);

let session, code;
const vote = (user, question, choice) =>
  as(user, `insert into public.responses (session_id, question_id, choice) values ($1, $2, $3)`, [session, question, choice]);

test('students cannot make quizzes; hosts only see their own', async () => {
  await assert.rejects(as(sam, `insert into public.quizzes (title) values ('Nope')`), /row-level security/);
  assert.equal((await as(otherHost, `select * from public.quizzes`)).length, 0);
  assert.equal((await as(otherHost, `select * from public.questions`)).length, 0);
});

test('starting a session makes a six-character join code', async () => {
  await assert.rejects(as(otherHost, `select * from public.start_session($1)`, [quiz]), /Only the quiz owner/);
  ({id: session, code} = (await as(host, `select * from public.start_session($1)`, [quiz]))[0]);
  assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
  // Many codes in a row are all valid and unique.
  const flat = [];
  for (let i = 0; i < 40; i++) flat.push((await as(host, `select code from public.start_session($1)`, [quiz]))[0].code);
  assert.ok(flat.every(c => /^[A-HJ-NP-Z2-9]{6}$/.test(c)));
  assert.equal(new Set([code, ...flat]).size, 41);
  await db.exec(`delete from public.poll_sessions where id <> '${session}'`);
});

test('students join with code and nickname; nicknames are unique per session', async () => {
  await assert.rejects(as(sam, `select public.join_session('ZZZZZZ', 'Sam')`), /No open session/);
  assert.equal((await as(sam, `select public.join_session($1, 'Sam')`, [code.toLowerCase()]))[0].join_session, session);
  await assert.rejects(as(kim, `select public.join_session($1, 'sam')`, [code]), /already has that nickname/);
  await as(kim, `select public.join_session($1, 'Kim')`, [code]);
  assert.deepEqual((await as(host, `select nickname from public.participants order by nickname`)).map(r => r.nickname), ['Kim', 'Sam']);
  assert.deepEqual((await as(sam, `select nickname from public.participants`)).map(r => r.nickname), ['Sam']);
});

test('students see only the current question, and only after the host opens it', async () => {
  assert.equal((await as(sam, `select * from public.questions`)).length, 0);
  await assert.rejects(as(sam, `select public.advance($1)`, [session]), /Only the host/);
  await as(host, `select public.advance($1)`, [session]);
  assert.deepEqual((await as(sam, `select prompt from public.questions`)).map(r => r.prompt), ['Favorite stack?']);
  assert.equal((await as(stranger, `select * from public.poll_sessions`)).length, 0);
  assert.equal((await as(stranger, `select * from public.questions`)).length, 0);
});

test('one vote per student per question, only on the current question', async () => {
  await vote(sam, q1, 0);
  await vote(kim, q1, 1);
  await assert.rejects(vote(sam, q1, 1), /duplicate key/);
  await assert.rejects(vote(sam, q2, 0), /row-level security/);       // not the current question
  await assert.rejects(vote(stranger, q1, 0), /row-level security/);  // never joined
  assert.equal((await as(sam, `select * from public.responses`)).length, 1);
  assert.equal((await as(host, `select * from public.responses`)).length, 2);
});

test('advancing past the last question ends the session; ended sessions take no votes or joins', async () => {
  await as(host, `select public.advance($1)`, [session]);
  await assert.rejects(vote(kim, q2, 3), /row-level security/);       // q2 has only 3 choices (0-2)
  await vote(sam, q2, 2);
  await as(host, `select public.advance($1)`, [session]);
  const [s] = await as(host, `select status, current_question_id, ended_at from public.poll_sessions where id = $1`, [session]);
  assert.equal(s.status, 'ended');
  assert.equal(s.current_question_id, null);
  assert.ok(s.ended_at);
  await assert.rejects(vote(kim, q2, 0), /row-level security/);
  await assert.rejects(as(stranger, `select public.join_session($1, 'Late')`, [code]), /No open session/);
});

test('a quiz that has run is locked, so saved results still match', async () => {
  assert.equal((await as(host, `update public.questions set prompt = 'Changed' where id = $1 returning id`, [q1])).length, 0);
  await assert.rejects(as(host, `insert into public.questions (quiz_id, prompt, choices) values ($1, 'New', '{a,b}')`, [quiz]), /row-level security/);
  const results = await as(host, `select question_id, choice, count(*)::int as n from public.responses
    where session_id = $1 group by 1, 2 order by 1, 2`, [session]);
  assert.equal(results.reduce((sum, r) => sum + r.n, 0), 3);
});

// ── Timers, answer keys and points (002) ────────────────────────────────

let quiz2, t1, t2, t3, s2, code2;
const vote2 = (user, question, choice) =>
  as(user, `insert into public.responses (session_id, question_id, choice) values ($1, $2, $3)`, [s2, question, choice]);
const board = user => as(user, `select * from public.leaderboard($1)`, [s2]);

test('only the quiz owner sets answer keys, and only to a real choice', async () => {
  quiz2 = (await as(host, `insert into public.quizzes (title) values ('Scored quiz') returning id`))[0].id;
  [t1, t2, t3] = (await as(host, `insert into public.questions (quiz_id, prompt, choices, position, time_limit) values
    ($1, 'Capital of France?', '{Rome,Paris,Oslo}', 0, 20),
    ($1, '2 + 2?', '{3,4}', 1, 10),
    ($1, 'Fun?', '{Yes,No}', 2, null) returning id`, [quiz2])).map(r => r.id);
  await as(host, `insert into public.answer_keys values ($1, 1), ($2, 1)`, [t1, t2]);
  await assert.rejects(as(host, `insert into public.answer_keys values ($1, 5)`, [t3]), /row-level security/);
  await assert.rejects(as(otherHost, `insert into public.answer_keys values ($1, 0)`, [t3]), /row-level security/);
  assert.equal((await as(otherHost, `select * from public.answer_keys`)).length, 0);
  assert.equal((await as(host, `select * from public.answer_keys`)).length, 2);
});

test('phones cannot read the answer until the host shows it', async () => {
  s2 = (await as(host, `select id from public.start_session($1)`, [quiz2]))[0].id;
  code2 = (await as(host, `select code from public.poll_sessions where id = $1`, [s2]))[0].code;
  await as(sam, `select public.join_session($1, 'Sam')`, [code2]);
  await as(kim, `select public.join_session($1, 'Kim')`, [code2]);
  await as(host, `select public.advance($1)`, [s2]);
  assert.equal((await as(sam, `select * from public.answer_keys`)).length, 0);
  // Answer keys can't be changed once the quiz has run.
  assert.equal((await as(host, `update public.answer_keys set correct = 0 where question_id = $1 returning *`, [t1])).length, 0);
});

test('students cannot fake their answer time', async () => {
  await assert.rejects(as(sam, `insert into public.responses (session_id, question_id, choice, created_at)
    values ($1, $2, 1, now() - interval '1 hour')`, [s2, t1]), /permission denied/);
});

test('scores count only after the answer is shown; voting closes then', async () => {
  await vote2(sam, t1, 1);   // right
  await vote2(kim, t1, 0);   // wrong
  assert.deepEqual((await board(sam)).map(r => r.score), [0, 0]);   // nothing given away yet
  await as(host, `update public.poll_sessions set revealed = true where id = $1`, [s2]);
  assert.deepEqual((await as(sam, `select correct from public.answer_keys`)).map(r => r.correct), [1]);
  await as(stranger, `select public.join_session($1, 'Late')`, [code2]);
  await assert.rejects(vote2(stranger, t1, 1), /row-level security/);
  const [first, ...rest] = await board(kim);
  assert.equal(first.nickname, 'Sam');
  assert.equal(first.place, 1);
  assert.ok(first.score > 950 && first.score <= 1000, `fast right answer scores near 1000, got ${first.score}`);
  assert.deepEqual(rest.map(r => [r.score, r.place]), [[0, 2], [0, 2]]);
  await assert.rejects(as(otherHost, `select * from public.leaderboard($1)`, [s2]), /Only people in this session/);
});

test('the timer closes voting on the server', async () => {
  await as(host, `select public.advance($1)`, [s2]);
  await vote2(kim, t2, 1);
  await db.exec(`update public.poll_sessions set question_started_at = now() - interval '13 seconds' where id = '${s2}'`);
  await assert.rejects(vote2(sam, t2, 1), /row-level security/);   // 10 s limit + 2 s grace is over
});

test('slow right answers score less; opinion polls score nothing; the final board ranks everyone', async () => {
  await db.exec(`update public.responses set elapsed_ms = 10000 where session_id = '${s2}' and question_id = '${t2}'`);
  await as(host, `select public.advance($1)`, [s2]);   // t2 is now in the past, so it counts
  await vote2(sam, t3, 0);
  await as(host, `select public.advance($1)`, [s2]);   // ends the session
  const final = await board(host);
  assert.deepEqual(final.map(r => [r.nickname, r.place]), [['Sam', 1], ['Kim', 2], ['Late', 3]]);
  assert.equal(final[1].score, 500);   // right, but at the buzzer
  assert.equal((await as(kim, `select * from public.answer_keys`)).length, 2);   // all answers visible once it ends
});

test('open questions take a short typed answer, not a choice, and score nothing', async () => {
  const quiz3 = (await as(host, `insert into public.quizzes (title) values ('Word cloud') returning id`))[0].id;
  await assert.rejects(as(host, `insert into public.questions (quiz_id, prompt, choices, kind) values ($1, 'x', '{A,B}', 'open')`, [quiz3]),
    /check constraint/);   // an open question has no choices
  await assert.rejects(as(host, `insert into public.questions (quiz_id, prompt, choices) values ($1, 'x', '{}')`, [quiz3]),
    /check constraint/);   // a choice question still needs 2 to 6
  const [open] = (await as(host, `insert into public.questions (quiz_id, prompt, choices, kind, position)
    values ($1, 'One word for this class?', '{}', 'open', 0) returning id`, [quiz3])).map(r => r.id);
  await assert.rejects(as(host, `insert into public.answer_keys (question_id, correct) values ($1, 0)`, [open]), /row-level security/);
  const {id: s3, code: code3} = (await as(host, `select * from public.start_session($1)`, [quiz3]))[0];
  const sam3 = {id: await newUser(), anonymous: true};
  await as(sam3, `select public.join_session($1, 'Sam')`, [code3]);
  await as(host, `select public.advance($1)`, [s3]);
  const send = (choice, answer) => as(sam3,
    `insert into public.responses (session_id, question_id, choice, answer) values ($1, $2, $3, $4)`, [s3, open, choice, answer]);
  await assert.rejects(send(0, null), /row-level security/);            // no choosing on an open question
  await assert.rejects(send(null, 'x'.repeat(41)), /check constraint/);  // 40 characters at most
  await assert.rejects(send(null, '    '), /check constraint/);          // blank after trimming
  await send(null, '  Super    fun ');
  assert.deepEqual(await as(host, `select answer, choice from public.responses where session_id = $1`, [s3]),
    [{answer: 'Super fun', choice: null}]);
  await assert.rejects(send(null, 'again'), /duplicate key/);           // still one answer each
  await as(host, `select public.advance($1)`, [s3]);
  assert.deepEqual((await as(host, `select * from public.leaderboard($1)`, [s3])).map(r => r.score), [0]);
});

test('choice questions still refuse typed answers', async () => {
  const quiz4 = (await as(host, `insert into public.quizzes (title) values ('Plain') returning id`))[0].id;
  const [q] = (await as(host, `insert into public.questions (quiz_id, prompt, choices) values ($1, 'Pick', '{A,B}') returning id`, [quiz4])).map(r => r.id);
  const {id: s4, code: code4} = (await as(host, `select * from public.start_session($1)`, [quiz4]))[0];
  const kim4 = {id: await newUser(), anonymous: true};
  await as(kim4, `select public.join_session($1, 'Kim')`, [code4]);
  await as(host, `select public.advance($1)`, [s4]);
  const send = (choice, answer) => as(kim4,
    `insert into public.responses (session_id, question_id, choice, answer) values ($1, $2, $3, $4)`, [s4, q, choice, answer]);
  await assert.rejects(send(null, 'A'), /row-level security/);
  await assert.rejects(send(0, 'A'), /check constraint/);
  await send(1, null);
});

test('the host can remove a student: their votes go, and they cannot rejoin', async () => {
  const quiz5 = (await as(host, `insert into public.quizzes (title) values ('Remove') returning id`))[0].id;
  const [q] = (await as(host, `insert into public.questions (quiz_id, prompt, choices) values ($1, 'Pick', '{A,B}') returning id`, [quiz5])).map(r => r.id);
  const {id: s5, code: code5} = (await as(host, `select * from public.start_session($1)`, [quiz5]))[0];
  const rude = {id: await newUser(), anonymous: true};
  await as(rude, `select public.join_session($1, 'Rude')`, [code5]);
  await as(host, `select public.advance($1)`, [s5]);
  await as(rude, `insert into public.responses (session_id, question_id, choice) values ($1, $2, 0)`, [s5, q]);
  await assert.rejects(as(rude, `select public.remove_participant($1, $2)`, [s5, rude.id]), /Only the host/);
  await assert.rejects(as(otherHost, `select public.remove_participant($1, $2)`, [s5, rude.id]), /Only the host/);
  await as(host, `select public.remove_participant($1, $2)`, [s5, rude.id]);
  assert.equal((await as(host, `select * from public.participants where session_id = $1`, [s5])).length, 0);
  assert.equal((await as(host, `select * from public.responses where session_id = $1`, [s5])).length, 0);
  assert.equal((await as(rude, `select * from public.poll_sessions where id = $1`, [s5])).length, 0);
  await assert.rejects(as(rude, `select public.join_session($1, 'Nice')`, [code5]), /removed you/);
  await assert.rejects(as(rude, `select * from public.removed_participants`), /permission denied/);   // no peeking at the list
});

test('only hosts upload question pictures, and only into their own folder', async () => {
  const upload = (user, name) => as(user, `insert into storage.objects (bucket_id, name) values ('question-images', $1)`, [name]);
  await upload(host, `${host.id}/a.png`);
  await assert.rejects(upload(host, `${otherHost.id}/b.png`), /row-level security/);
  await assert.rejects(upload(sam, `${sam.id}/c.png`), /row-level security/);   // anonymous students can't
  await assert.rejects(as(host, `insert into storage.objects (bucket_id, name) values ('avatars', $1)`, [`${host.id}/d.png`]), /row-level security|foreign key/);
});
