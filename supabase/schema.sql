-- The database behind sign-in. It is already applied to the Supabase project "hyperdrive";
-- this copy is here so you can read it (or build the same project again).

create table public.players (
  id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 20),
  matches integer not null default 0 check (matches >= 0),
  best_score integer not null default 0 check (best_score >= 0),
  created_at timestamptz not null default now()
);

-- Row level security: each signed-in player can only see and change their own row.
alter table public.players enable row level security;
create policy "read own row" on public.players for select to authenticated using ((select auth.uid()) = id);
create policy "add own row" on public.players for insert to authenticated with check ((select auth.uid()) = id);
create policy "change own row" on public.players for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
revoke all on public.players from anon, authenticated;
grant select, insert, update on public.players to authenticated;

-- one finished match: add 1 and keep the higher score
create function public.record_match(score integer) returns void
language sql security invoker set search_path = ''
as $$
  update public.players
  set matches = matches + 1, best_score = greatest(best_score, score)
  where id = (select auth.uid());
$$;
revoke execute on function public.record_match(integer) from public, anon;
grant execute on function public.record_match(integer) to authenticated;

-- a tiny request the game makes when it opens, so a free project does not fall asleep while people play
create function public.ping() returns integer
language sql security invoker set search_path = ''
as $$ select 1 $$;
grant execute on function public.ping() to anon, authenticated;
