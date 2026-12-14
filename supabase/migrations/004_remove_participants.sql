-- The host can remove a student from a session (a rude nickname, a prank). Their votes go with them,
-- and the same sign-in can't rejoin that session.

create table public.removed_participants (
  session_id uuid not null references public.poll_sessions on delete cascade,
  user_id    uuid not null references auth.users on delete cascade,
  primary key (session_id, user_id)
);
-- No policies and no grants: only the functions below read or write it.
alter table public.removed_participants enable row level security;
revoke all on public.removed_participants from anon, authenticated;

create function public.remove_participant(p_session uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.hosts_session(p_session) then raise exception 'Only the host can do that'; end if;
  insert into public.removed_participants (session_id, user_id) values (p_session, p_user) on conflict do nothing;
  delete from public.participants where session_id = p_session and user_id = p_user;   -- their votes cascade
end $$;

-- Same as 001, plus the removed check.
create or replace function public.join_session(p_code text, p_nickname text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare s uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select id into s from public.poll_sessions where code = upper(trim(p_code)) and status <> 'ended';
  if s is null then raise exception 'No open session uses that code'; end if;
  if exists (select 1 from public.removed_participants where session_id = s and user_id = auth.uid()) then
    raise exception 'The host removed you from this session';
  end if;
  insert into public.participants (session_id, user_id, nickname) values (s, auth.uid(), trim(p_nickname))
  on conflict (session_id, user_id) do update set nickname = excluded.nickname;
  return s;
exception when unique_violation then
  raise exception 'Someone already has that nickname. Pick another.';
end $$;

revoke execute on function public.remove_participant(uuid, uuid) from public, anon;
grant execute on function public.remove_participant(uuid, uuid) to authenticated;
