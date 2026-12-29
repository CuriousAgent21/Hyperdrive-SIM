-- Run this once in Supabase (SQL Editor): your fouls cut Shards and ranking points.
-- Run it AFTER ultra-hard.sql (it already includes the Ultra Hard 3x).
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
