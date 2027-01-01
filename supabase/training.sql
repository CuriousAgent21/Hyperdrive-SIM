-- Secure training mode. Run this once on the Supabase project "hyperdrive" (SQL Editor), before using the Training button.
--
-- SET YOUR KEY (once, in the Supabase SQL Editor; change 000000 to your own six digits, then delete the query):
--   select public.training_set_key('000000');
-- The database keeps only a scrambled copy (bcrypt). Setting a new key signs out every training device.
--
-- SWITCH EVERY DEVICE OFF:   delete from public.training_devices;
-- DELETE ALL RECORDINGS:     delete from public.training_runs;

create extension if not exists pgcrypto with schema extensions;

create table public.training_key (
  id boolean primary key default true check (id),      -- only one row can exist
  hash text not null
);
create table public.training_devices (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  token_hash text not null unique
);
create table public.training_runs (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  device_id bigint references public.training_devices (id) on delete set null,
  meta jsonb not null,             -- level, mode, score... readable
  data text not null               -- the recording: JSON, gzip, base64
);
alter table public.training_key enable row level security;       -- no policies: visitors cannot read or change these
alter table public.training_devices enable row level security;
alter table public.training_runs enable row level security;
revoke all on public.training_key, public.training_devices, public.training_runs from anon, authenticated;

-- For you only (SQL Editor). The game cannot call it.
create function public.training_set_key(p_key text) returns text
language plpgsql security definer set search_path = ''
as $$
begin
  if p_key !~ '^[0-9]{6}$' or p_key = '000000' then raise exception 'Use six digits (not 000000).'; end if;
  insert into public.training_key (id, hash) values (true, extensions.crypt(p_key, extensions.gen_salt('bf', 10)))
    on conflict (id) do update set hash = excluded.hash;
  delete from public.training_devices where true;
  return 'Training key saved.';
end $$;
revoke execute on function public.training_set_key(text) from public, anon, authenticated;

-- The game sends the typed key. Right key: this device gets its own long random pass (the key is never stored on it).
-- Wrong guesses: 5 per address in 15 minutes, and 30 from everybody together in a day.
create function public.training_login(p_key text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_token uuid := gen_random_uuid();
begin
  perform pg_advisory_xact_lock(hashtext('training_login'));     -- one guess at a time, so the limits cannot be raced
  if public.ip_too_fast('training_fail', 5, 15)
     or (select count(*) from public.ip_activity where kind = 'training_fail' and at > now() - interval '1 day') >= 30 then
    return jsonb_build_object('locked', true);
  end if;
  if not exists (select 1 from public.training_key k where k.hash = extensions.crypt(coalesce(p_key, ''), k.hash)) then
    insert into public.ip_activity (ip, kind) values (coalesce(public.request_ip(), '0.0.0.0'::inet), 'training_fail');
    return jsonb_build_object('locked', false);
  end if;
  insert into public.training_devices (token_hash) values (encode(sha256(convert_to(v_token::text, 'UTF8')), 'hex'));
  return jsonb_build_object('token', v_token);
end $$;

-- Save one match. Returns 'saved', 'denied' (this device is not signed in) or 'full' (too many or too big).
create function public.training_upload(p_token uuid, p_meta jsonb, p_data text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_device bigint;
begin
  select id into v_device from public.training_devices
   where token_hash = encode(sha256(convert_to(p_token::text, 'UTF8')), 'hex');
  if v_device is null then return 'denied'; end if;
  if length(p_data) > 500000 or length(p_meta::text) > 2000
     or (select count(*) from public.training_runs) >= 600
     or (select count(*) from public.training_runs where device_id = v_device and created_at > now() - interval '1 hour') >= 40 then
    return 'full';
  end if;
  insert into public.training_runs (device_id, meta, data) values (v_device, p_meta, p_data);
  return 'saved';
end $$;

revoke execute on function public.training_login(text), public.training_upload(uuid, jsonb, text) from public;
grant execute on function public.training_login(text), public.training_upload(uuid, jsonb, text) to anon, authenticated;
