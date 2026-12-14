-- Live classroom poll schema. Run once in the Supabase SQL editor (the same project as the Kanban board,
-- so hosts sign in with the same accounts). Students use Supabase anonymous sign-ins: no account needed.

-- ── Tables ──────────────────────────────────────────────────────────────

create table public.quizzes (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users on delete cascade,
  title      text not null check (length(trim(title)) between 1 and 100),
  created_at timestamptz not null default now()
);

create table public.questions (
  id       uuid primary key default gen_random_uuid(),
  quiz_id  uuid not null references public.quizzes on delete cascade,
  prompt   text not null check (length(trim(prompt)) between 1 and 300),
  choices  text[] not null check (cardinality(choices) between 2 and 6),
  position int not null default 0
);

create table public.poll_sessions (
  id                  uuid primary key default gen_random_uuid(),
  quiz_id             uuid not null references public.quizzes on delete cascade,
  host_id             uuid not null references auth.users on delete cascade,
  code                text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  status              text not null default 'lobby' check (status in ('lobby', 'live', 'ended')),
  current_question_id uuid references public.questions on delete set null,
  created_at          timestamptz not null default now(),
  ended_at            timestamptz
);

create table public.participants (
  session_id uuid not null references public.poll_sessions on delete cascade,
  user_id    uuid not null references auth.users on delete cascade,
  nickname   text not null check (length(trim(nickname)) between 1 and 24),
  joined_at  timestamptz not null default now(),
  primary key (session_id, user_id)
);
create unique index participants_nickname on public.participants (session_id, lower(nickname));

-- The primary key is the "one vote per student per question" rule.
create table public.responses (
  session_id     uuid not null,
  question_id    uuid not null references public.questions on delete cascade,
  participant_id uuid not null default auth.uid(),
  choice         int  not null check (choice >= 0),
  created_at     timestamptz not null default now(),
  primary key (session_id, question_id, participant_id),
  foreign key (session_id, participant_id) references public.participants on delete cascade
);

create index on public.questions (quiz_id, position);
create index on public.poll_sessions (host_id, created_at desc);
create index on public.poll_sessions (quiz_id);

-- ── Helpers (security definer so policies don't recurse into each other) ─

-- A signed-in account, not an anonymous student.
create function public.is_host() returns boolean
language sql stable set search_path = '' as $$
  select auth.uid() is not null and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false;
$$;

create function public.owns_quiz(q uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.quizzes where id = q and owner_id = auth.uid());
$$;

create function public.hosts_session(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.poll_sessions where id = s and host_id = auth.uid());
$$;

create function public.joined_session(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.participants where session_id = s and user_id = auth.uid());
$$;

-- Students may read a question only while it is the current question of a session they joined.
create function public.is_current_question_for_me(q uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.poll_sessions s
    join public.participants p on p.session_id = s.id and p.user_id = auth.uid()
    where s.current_question_id = q
  );
$$;

-- A quiz that has been run is locked, so past results keep matching their questions.
create function public.quiz_has_run(q uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.poll_sessions where quiz_id = q);
$$;

-- A vote is valid only for the live session's current question, with a choice that exists.
create function public.vote_is_valid(s uuid, q uuid, c int) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.poll_sessions ps join public.questions qu on qu.id = ps.current_question_id
    where ps.id = s and ps.status = 'live' and qu.id = q and c < cardinality(qu.choices)
  );
$$;

-- ── RPCs ────────────────────────────────────────────────────────────────

-- Start a session with a fresh six-character join code (no 0/O, 1/I/L, so it reads well on a projector).
create function public.start_session(p_quiz uuid) returns public.poll_sessions
language plpgsql security definer set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  new_code text;
  result public.poll_sessions;
begin
  if not public.is_host() or not public.owns_quiz(p_quiz) then raise exception 'Only the quiz owner can start it'; end if;
  if not exists (select 1 from public.questions where quiz_id = p_quiz) then raise exception 'Add a question first'; end if;
  loop
    select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '')
      into new_code from generate_series(1, 6);
    begin
      insert into public.poll_sessions (quiz_id, host_id, code) values (p_quiz, auth.uid(), new_code)
      returning * into result;
      return result;
    exception when unique_violation then
      -- Code already in use: try another.
    end;
  end loop;
end $$;

-- A student joins with the code and a nickname. Rejoining (say, after a refresh) keeps their votes.
create function public.join_session(p_code text, p_nickname text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare s uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select id into s from public.poll_sessions where code = upper(trim(p_code)) and status <> 'ended';
  if s is null then raise exception 'No open session uses that code'; end if;
  insert into public.participants (session_id, user_id, nickname) values (s, auth.uid(), trim(p_nickname))
  on conflict (session_id, user_id) do update set nickname = excluded.nickname;
  return s;
exception when unique_violation then
  raise exception 'Someone already has that nickname. Pick another.';
end $$;

-- Host moves everyone to the next question; after the last one the session ends.
create function public.advance(p_session uuid) returns void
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
    update public.poll_sessions set status = 'ended', current_question_id = null, ended_at = now() where id = p_session;
  else
    update public.poll_sessions set status = 'live', current_question_id = next_q where id = p_session;
  end if;
end $$;

-- ── Row Level Security ──────────────────────────────────────────────────

alter table public.quizzes       enable row level security;
alter table public.questions     enable row level security;
alter table public.poll_sessions enable row level security;
alter table public.participants  enable row level security;
alter table public.responses     enable row level security;

create policy "hosts manage own quizzes" on public.quizzes for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid() and public.is_host());

create policy "owners read questions" on public.questions for select to authenticated
  using (public.owns_quiz(quiz_id) or public.is_current_question_for_me(id));
create policy "owners add questions to unrun quizzes" on public.questions for insert to authenticated
  with check (public.owns_quiz(quiz_id) and not public.quiz_has_run(quiz_id));
create policy "owners edit unrun quizzes" on public.questions for update to authenticated
  using (public.owns_quiz(quiz_id) and not public.quiz_has_run(quiz_id))
  with check (public.owns_quiz(quiz_id) and not public.quiz_has_run(quiz_id));
create policy "owners delete from unrun quizzes" on public.questions for delete to authenticated
  using (public.owns_quiz(quiz_id) and not public.quiz_has_run(quiz_id));

-- Sessions are created by start_session() and moved by advance(); hosts may end or delete them.
create policy "host and participants read session" on public.poll_sessions for select to authenticated
  using (host_id = auth.uid() or public.joined_session(id));
create policy "host ends session" on public.poll_sessions for update to authenticated
  using (host_id = auth.uid()) with check (host_id = auth.uid());
create policy "host deletes session" on public.poll_sessions for delete to authenticated
  using (host_id = auth.uid());

-- Participants are added by join_session().
create policy "host sees everyone, students see themselves" on public.participants for select to authenticated
  using (user_id = auth.uid() or public.hosts_session(session_id));

create policy "host sees all votes, students see their own" on public.responses for select to authenticated
  using (participant_id = auth.uid() or public.hosts_session(session_id));
create policy "students vote on the current question" on public.responses for insert to authenticated
  with check (participant_id = auth.uid() and public.joined_session(session_id)
              and public.vote_is_valid(session_id, question_id, choice));

-- ── Grants ──────────────────────────────────────────────────────────────

revoke all on public.quizzes, public.questions, public.poll_sessions, public.participants, public.responses
  from anon, authenticated;
grant select, insert, update, delete on public.quizzes       to authenticated;
grant select, insert, update, delete on public.questions     to authenticated;
grant select, update, delete         on public.poll_sessions to authenticated;
grant select                         on public.participants  to authenticated;
grant select, insert                 on public.responses     to authenticated;

revoke execute on function public.start_session(uuid), public.join_session(text, text), public.advance(uuid),
  public.is_host(), public.owns_quiz(uuid), public.hosts_session(uuid), public.joined_session(uuid),
  public.is_current_question_for_me(uuid), public.quiz_has_run(uuid), public.vote_is_valid(uuid, uuid, int)
  from public, anon;
grant execute on function public.start_session(uuid), public.join_session(text, text), public.advance(uuid),
  public.is_host(), public.owns_quiz(uuid), public.hosts_session(uuid), public.joined_session(uuid),
  public.is_current_question_for_me(uuid), public.quiz_has_run(uuid), public.vote_is_valid(uuid, uuid, int)
  to authenticated;

-- ── Realtime: students follow the session row, the host watches joins and votes arrive ──

alter publication supabase_realtime add table public.poll_sessions, public.participants, public.responses;
