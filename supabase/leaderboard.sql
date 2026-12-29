-- Leaderboard. Already applied to the Supabase project "hyperdrive"; this copy is here so you can read it.
-- The game never writes points itself: it says what happened in the match, and the database works them out.
-- The numbers below must match config/rewards.js. If you change one, change both.

create table public.ranks (
  guest boolean not null,
  player uuid not null,                 -- signed in: the user id. Guest: a random id kept in that browser
  name text check (char_length(name) between 1 and 20),
  shards integer not null default 0,
  points integer not null default 0,    -- ranking points
  matches integer not null default 0,
  last_match timestamptz,
  primary key (guest, player)
);
alter table public.ranks enable row level security;    -- no policies: nobody reads or writes the table directly
revoke all on public.ranks from anon, authenticated;

create function public.submit_match(p_guest uuid, p_facts jsonb)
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
begin
  if v_player is null then raise exception 'no player'; end if;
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

create function public.my_rank(p_guest uuid)
returns table (shards integer, points integer, name text)
language sql stable security definer set search_path = ''
as $$
  select k.shards, k.points, k.name from public.ranks k
  where k.guest = (auth.uid() is null) and k.player = coalesce(auth.uid(), p_guest);
$$;

-- the name a guest shows on the leaderboard (signed-in players use their player name)
create function public.set_guest_name(p_guest uuid, p_name text) returns void
language sql security definer set search_path = ''
as $$
  insert into public.ranks (guest, player, name)
  select true, p_guest, left(btrim(p_name), 20)
  where p_guest is not null and btrim(p_name) <> ''
  on conflict (guest, player) do update set name = excluded.name;
$$;

-- the top 20 (names and points only, never emails or ids), plus your own place
create function public.leaderboard(p_guest uuid)
returns table (place bigint, name text, points integer, guest boolean, me boolean)
language sql stable security definer set search_path = ''
as $$
  with board as (
    select coalesce(p.name, k.name) as name, k.points, k.guest, k.player,
           rank() over (order by k.points desc) as place
    from public.ranks k
    left join public.players p on not k.guest and p.id = k.player
    where k.points > 0 and coalesce(p.name, k.name) is not null
  ), mine as (
    select *, (guest = (auth.uid() is null) and player = coalesce(auth.uid(), p_guest)) is true as me from board
  )
  select place, name, points, guest, me from mine where place <= 20 or me order by place, name limit 25;
$$;

revoke execute on function public.submit_match(uuid, jsonb), public.my_rank(uuid), public.set_guest_name(uuid, text), public.leaderboard(uuid) from public;
grant execute on function public.submit_match(uuid, jsonb), public.my_rank(uuid), public.set_guest_name(uuid, text), public.leaderboard(uuid) to anon, authenticated;
