-- Run this once in Supabase (SQL Editor), after foul-penalty.sql.
-- Closes two cheat paths found in a security audit (29 Dec 2026):
--
--  1) A guest's id is just a random number the BROWSER makes up (board.js /
--     guestId()). The only anti-spam rule was "the same guest can't submit
--     twice within 100 seconds" -- but nothing stopped a script from making
--     up a BRAND NEW guest id before every single submit_match call, which
--     skips that rule completely and mints unlimited Shards/points.
--
--  2) A signed-in player's row (public.players) could be changed directly --
--     PATCH best_score or matches straight from the browser -- instead of
--     only through record_match(), which is the function that actually
--     checks "is this really higher than before" and "+1 match".
--
-- The fix for #1 is not to trust guest ids at all for the spam check.
-- Instead we count how many BRAND NEW guest ids have shown up from the same
-- network address recently. A real visitor (even a whole classroom on one
-- Wi-Fi at a fair) only ever needs one new guest slot per device, so the
-- limit below (6 new guests per address per 10 minutes) is generous for
-- real people and still stops a script from minting hundreds in a loop.
-- If we can't tell the address (header missing), we do not block anyone --
-- better to lose this one safety net than to lock out real players.

-- #2: only `name` can be changed directly. Score and match count can only
-- change through record_match(), which does the real checking.
revoke update on public.players from authenticated;
grant update (name) on public.players to authenticated;

-- #1: a small log of "this kind of thing happened from this address, just now".
-- Used for both new-guest spam and feedback spam below.
create table public.ip_activity (
  ip inet not null,
  kind text not null,              -- 'new_guest' or 'feedback'
  at timestamptz not null default now()
);
alter table public.ip_activity enable row level security;   -- no policies: only server-side functions touch it
revoke all on public.ip_activity from anon, authenticated;
create index ip_activity_lookup on public.ip_activity (kind, ip, at);
-- This table only grows. If it ever gets big, it is safe to run, any time:
--   delete from public.ip_activity where at < now() - interval '1 day';

-- Best-effort real address of whoever is calling right now. Supabase's edge
-- passes this along as a request header; if it is ever missing, this
-- returns null rather than guessing.
create function public.request_ip() returns inet
language sql stable set search_path = ''
as $$
  select nullif(coalesce(
    current_setting('request.headers', true)::json ->> 'cf-connecting-ip',
    split_part(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ',', 1)
  ), '')::inet
$$;

-- True if this address has logged `kind` at least `limit_n` times in the
-- last `minutes` minutes.
create function public.ip_too_fast(kind text, limit_n int, minutes int) returns boolean
language plpgsql stable set search_path = ''
as $$
declare
  v_ip inet := public.request_ip();
begin
  if v_ip is null then return false; end if;   -- can't tell who it is: don't block real players over it
  return (
    select count(*) from public.ip_activity a
    where a.kind = ip_too_fast.kind and a.ip = v_ip and a.at > now() - make_interval(mins => minutes)
  ) >= limit_n;
end $$;

create function public.log_ip_activity(kind text) returns void
language plpgsql set search_path = ''
as $$
declare
  v_ip inet := public.request_ip();
begin
  if v_ip is not null then insert into public.ip_activity (ip, kind) values (v_ip, kind); end if;
end $$;

-- submit_match: same scoring as foul-penalty.sql, plus the new-guest check.
create or replace function public.submit_match(p_guest uuid, p_facts jsonb)
returns table (shards integer, points integer)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_guest boolean := auth.uid() is null;
  v_player uuid := coalesce(auth.uid(), p_guest);
  practice boolean := coalesce((p_facts->>'practice')::boolean, false);
  station text := coalesce(p_facts->>'station', 'none');
  stars int := least(greatest(coalesce((p_facts->>'starCores')::int, 0), 0), 3);
  full_map boolean := coalesce((p_facts->>'starMap')::boolean, false);
  goals int := least(greatest(coalesce((p_facts->>'cores')::int, 0), 0) / 3, 4);
  payload boolean := coalesce((p_facts->>'payload')::boolean, false);
  clean boolean := coalesce((p_facts->>'noFouls')::boolean, false);
  cut int := greatest(coalesce((p_facts->>'majors')::int, 0), 0) * 2 + greatest(coalesce((p_facts->>'minors')::int, 0), 0);
  s numeric; r numeric; m numeric := 1;
  is_new_guest boolean;
begin
  if v_player is null then raise exception 'no player'; end if;

  -- a guest id nobody has ever seen before: only let a few of these happen
  -- per address per few minutes, so a script can't mint fresh ones forever.
  is_new_guest := v_guest and not exists (select 1 from public.ranks where guest = true and player = v_player);
  if is_new_guest then
    if public.ip_too_fast('new_guest', 6, 10) then
      raise exception 'Too many new guests from this connection just now. Play a bit, then try again.';
    end if;
    perform public.log_ip_activity('new_guest');
  end if;

  s := 10 + (station = 'balance')::int * 10 + (station = 'dock')::int * 5 + payload::int * 5
       + stars * 5 + full_map::int * 20 + goals * 5 + clean::int * 10;
  r := 5 + (station = 'balance')::int * 15 + (station = 'dock')::int * 8 + payload::int * 10
       + stars * 8 + full_map::int * 25 + goals * 10 + clean::int * 10;
  s := greatest(s - cut, 0); r := greatest(r - cut, 0);
  if practice then
    r := 0;
  else
    m := case p_facts->>'result' when 'win' then 2 when 'draw' then 1 else 0.5 end
       * case p_facts->>'difficulty' when 'ultra' then 3 when 'hard' then 2 when 'medium' then 1.5 else 1 end;
  end if;
  s := s * m; r := r * m;
  if coalesce((p_facts->>'assist')::boolean, false) then s := s / 3; r := r / 3; end if;
  if cut > 0 and not practice and p_facts->>'result' = 'win' then
    if round(s) = 0 then s := 5; end if;
    if round(r) = 0 then r := 5; end if;
  end if;

  insert into public.ranks (guest, player) values (v_guest, v_player) on conflict do nothing;
  -- a match lasts 150 s, so two results closer than 100 s apart are not both real
  update public.ranks k set
    shards = k.shards + round(s)::int,
    points = k.points + round(r)::int,
    matches = k.matches + 1,
    last_match = now()
  where k.guest = v_guest and k.player = v_player
    and (k.last_match is null or k.last_match < now() - interval '100 seconds');
  return query select k.shards, k.points from public.ranks k where k.guest = v_guest and k.player = v_player;
end $$;

-- set_guest_name: same per-address new-guest limit, so a script can't flood
-- the leaderboard with rude names under endless fresh ids either.
create or replace function public.set_guest_name(p_guest uuid, p_name text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  is_new_guest boolean;
begin
  if p_guest is null or btrim(coalesce(p_name, '')) = '' then return; end if;
  is_new_guest := not exists (select 1 from public.ranks where guest = true and player = p_guest);
  if is_new_guest then
    if public.ip_too_fast('new_guest', 6, 10) then
      raise exception 'Too many new guests from this connection just now. Play a bit, then try again.';
    end if;
    perform public.log_ip_activity('new_guest');
  end if;
  insert into public.ranks (guest, player, name)
  values (true, p_guest, left(btrim(p_name), 20))
  on conflict (guest, player) do update set name = excluded.name;
end $$;

-- send_feedback: a simple per-address limit (no identity involved here at all).
create or replace function public.send_feedback(p_rating int, p_comment text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if public.ip_too_fast('feedback', 5, 10) then
    raise exception 'Too many messages from this connection just now. Try again in a few minutes.';
  end if;
  perform public.log_ip_activity('feedback');
  insert into public.feedback (rating, comment) values (p_rating, left(btrim(coalesce(p_comment, '')), 1000));
end $$;
