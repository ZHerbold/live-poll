-- Timers, correct answers, points and the end-of-quiz podium. Run once in the Supabase SQL editor, after 001.

-- ── Timer per question (null = no limit) ────────────────────────────────

alter table public.questions add column time_limit int default 20 check (time_limit between 5 and 300);

-- When the current question opened, and whether the host has shown its answer (which closes voting).
alter table public.poll_sessions
  add column question_started_at timestamptz,
  add column revealed boolean not null default false;

-- ── Answer keys: their own table, so phones can't read the answer while voting ──
-- A question with no key is an opinion poll: it scores nothing.

create table public.answer_keys (
  question_id uuid primary key references public.questions on delete cascade,
  correct     int  not null check (correct >= 0)
);

-- ── Votes are timed by the server ───────────────────────────────────────

alter table public.responses add column elapsed_ms int;

create function public.stamp_response() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.created_at := now();
  new.elapsed_ms := (select (extract(epoch from now() - question_started_at) * 1000)::int
                     from public.poll_sessions where id = new.session_id);
  return new;
end $$;
create trigger responses_stamp before insert on public.responses for each row execute function public.stamp_response();

-- ── Helpers ─────────────────────────────────────────────────────────────

create function public.owns_question(q uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.questions qu join public.quizzes z on z.id = qu.quiz_id
                 where qu.id = q and z.owner_id = auth.uid());
$$;

create function public.question_has_run(q uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.questions qu join public.poll_sessions s on s.quiz_id = qu.quiz_id where qu.id = q);
$$;

create function public.question_choice_count(q uuid) returns int
language sql stable security definer set search_path = '' as $$
  select cardinality(choices) from public.questions where id = q;
$$;

-- A student sees a question's answer once the host shows it, or once the session is over.
create function public.answer_visible_to_me(q uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.poll_sessions s
    join public.participants p on p.session_id = s.id and p.user_id = auth.uid()
    join public.questions qu on qu.quiz_id = s.quiz_id and qu.id = q
    where (s.current_question_id = q and s.revealed) or s.status = 'ended'
  );
$$;

-- Same rule as before, plus: voting closes when the answer is shown or the timer runs out
-- (2 seconds of grace for slow phones and clocks).
create or replace function public.vote_is_valid(s uuid, q uuid, c int) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.poll_sessions ps join public.questions qu on qu.id = ps.current_question_id
    where ps.id = s and ps.status = 'live' and qu.id = q and c < cardinality(qu.choices)
      and not ps.revealed
      and (qu.time_limit is null or ps.question_started_at is null
           or now() <= ps.question_started_at + make_interval(secs => qu.time_limit + 2))
  );
$$;

-- advance() now also restarts the clock and hides the answer for the new question.
create or replace function public.advance(p_session uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare sess public.poll_sessions; next_q uuid;
begin
  select * into sess from public.poll_sessions where id = p_session and host_id = auth.uid();
  if sess.id is null then raise exception 'Only the host can do that'; end if;
  if sess.status = 'ended' then return; end if;
  select q.id into next_q from public.questions q
  where q.quiz_id = sess.quiz_id
    and q.position > coalesce((select position from public.questions where id = sess.current_question_id), -1)
  order by q.position limit 1;
  if next_q is null then
    update public.poll_sessions set status = 'ended', current_question_id = null, ended_at = now(), revealed = false
    where id = p_session;
  else
    update public.poll_sessions set status = 'live', current_question_id = next_q, question_started_at = now(), revealed = false
    where id = p_session;
  end if;
end $$;

-- Scores so far. A question counts once its answer is shown, so the board never gives an answer away.
-- Right answer: 1000 points with no timer; with a timer, 500 to 1000 depending on speed.
create function public.leaderboard(p_session uuid)
returns table (nickname text, score int, place int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.hosts_session(p_session) or public.joined_session(p_session)) then
    raise exception 'Only people in this session can see its scores';
  end if;
  return query
  with sess as (
    select s.*, (select position from public.questions where id = s.current_question_id) as current_position
    from public.poll_sessions s where s.id = p_session
  ), closed as (
    select q.id, q.time_limit from public.questions q, sess
    where q.quiz_id = sess.quiz_id
      and (sess.status = 'ended' or q.position < sess.current_position or (q.id = sess.current_question_id and sess.revealed))
  ), scores as (
    select p.nickname, coalesce(sum(
             case when c.id is null then 0   -- wrong, unanswered, opinion poll, or not shown yet
                  when c.time_limit is null then 1000
                  else 500 + round(500 * greatest(0, 1 - coalesce(r.elapsed_ms, 0) / (c.time_limit * 1000.0))) end
           ), 0)::int as score
    from public.participants p
    left join public.responses r on r.session_id = p.session_id and r.participant_id = p.user_id
    left join public.answer_keys k on k.question_id = r.question_id and k.correct = r.choice
    left join closed c on c.id = k.question_id
    where p.session_id = p_session
    group by p.user_id, p.nickname
  )
  select s.nickname, s.score, (rank() over (order by s.score desc))::int from scores s
  order by s.score desc, s.nickname;
end $$;

-- Phones line their countdown up with the database clock.
create function public.server_time() returns timestamptz language sql stable as $$ select now(); $$;

-- ── Row Level Security and grants ───────────────────────────────────────

alter table public.answer_keys enable row level security;

create policy "owners and revealed answers" on public.answer_keys for select to authenticated
  using (public.owns_question(question_id) or public.answer_visible_to_me(question_id));
create policy "owners set answers on unrun quizzes" on public.answer_keys for insert to authenticated
  with check (public.owns_question(question_id) and not public.question_has_run(question_id)
              and correct < public.question_choice_count(question_id));
create policy "owners change answers on unrun quizzes" on public.answer_keys for update to authenticated
  using (public.owns_question(question_id) and not public.question_has_run(question_id))
  with check (public.owns_question(question_id) and not public.question_has_run(question_id)
              and correct < public.question_choice_count(question_id));
create policy "owners clear answers on unrun quizzes" on public.answer_keys for delete to authenticated
  using (public.owns_question(question_id) and not public.question_has_run(question_id));

revoke all on public.answer_keys from anon, authenticated;
grant select, insert, update, delete on public.answer_keys to authenticated;

-- Students send only these columns; the trigger stamps the time.
revoke insert on public.responses from authenticated;
grant insert (session_id, question_id, choice) on public.responses to authenticated;

revoke execute on function public.stamp_response(), public.owns_question(uuid), public.question_has_run(uuid),
  public.question_choice_count(uuid), public.answer_visible_to_me(uuid), public.leaderboard(uuid), public.server_time()
  from public, anon;
grant execute on function public.owns_question(uuid), public.question_has_run(uuid), public.question_choice_count(uuid),
  public.answer_visible_to_me(uuid), public.leaderboard(uuid), public.server_time()
  to authenticated;
