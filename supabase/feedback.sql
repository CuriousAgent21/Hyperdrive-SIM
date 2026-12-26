-- Feedback. Already applied to the Supabase project "hyperdrive"; this copy is here so you can read it.
-- Read the answers in Supabase: Table Editor -> feedback.
create table public.feedback (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  rating smallint not null check (rating between 1 and 5),
  comment text not null default '' check (char_length(comment) <= 1000)
);
alter table public.feedback enable row level security;   -- no policies: visitors cannot read or change it
revoke all on public.feedback from anon, authenticated;

-- the only thing the game can do: add one answer
create function public.send_feedback(p_rating int, p_comment text) returns void
language sql security definer set search_path = ''
as $$
  insert into public.feedback (rating, comment) values (p_rating, left(btrim(coalesce(p_comment, '')), 1000));
$$;
revoke execute on function public.send_feedback(int, text) from public;
grant execute on function public.send_feedback(int, text) to anon, authenticated;
