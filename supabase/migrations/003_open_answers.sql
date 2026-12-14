-- Open-answer questions: students type a short answer and the host sees a live word cloud.
-- Run once in the Supabase SQL editor, after 002_timers_points.sql.

alter table public.questions add column kind text not null default 'choice' check (kind in ('choice', 'open'));
-- A multiple-choice question has 2 to 6 choices; an open question has none.
alter table public.questions drop constraint questions_choices_check;
alter table public.questions add constraint questions_choices_check check (
  (kind = 'choice' and cardinality(choices) between 2 and 6) or (kind = 'open' and cardinality(choices) = 0));

-- A vote is either a choice number or a typed answer, never both.
alter table public.responses alter column choice drop not null;
alter table public.responses add column answer text check (length(answer) between 1 and 40);
alter table public.responses add constraint responses_choice_or_answer check ((choice is null) <> (answer is null));

-- Trim typed answers on the server, as well as stamping the time.
create or replace function public.stamp_response() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.created_at := now();
  new.elapsed_ms := (select (extract(epoch from now() - question_started_at) * 1000)::int
                     from public.poll_sessions where id = new.session_id);
  new.answer := nullif(regexp_replace(trim(new.answer), '\s+', ' ', 'g'), '');
  return new;
end $$;

-- Same rules as before (current question, not revealed, within the time limit), plus:
-- a choice question needs a valid choice, an open question needs no choice (the answer is checked above).
create or replace function public.vote_is_valid(s uuid, q uuid, c int) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.poll_sessions ps join public.questions qu on qu.id = ps.current_question_id
    where ps.id = s and ps.status = 'live' and qu.id = q
      and ((qu.kind = 'choice' and c < cardinality(qu.choices)) or (qu.kind = 'open' and c is null))
      and not ps.revealed
      and (qu.time_limit is null or ps.question_started_at is null
           or now() <= ps.question_started_at + make_interval(secs => qu.time_limit + 2))
  );
$$;

grant insert (answer) on public.responses to authenticated;
