-- 0001_hosted.sql
-- Hosted friends' hubs: tables, row level security, invite gate, AI usage functions.
-- Paste this whole file into the Supabase SQL editor and run it once. It is safe to run again.
-- No psql meta-commands. Month keys are UTC: to_char(now() at time zone 'utc', 'YYYY-MM').

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.invites (
  email text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);

create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  action text not null,
  subject_id text
);

create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Columns mirror the `jobs` table in src/lib/jobs/pipeline.ts. Dates stay ISO text
-- (YYYY-MM-DD) like the local file; created_at/updated_at become timestamptz.
create table if not exists public.pipeline_items (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  company text not null,
  employer_domain text not null,
  posting_url text not null,
  description text,
  source text not null,
  stage text not null,
  contact_name text,
  contact_relationship text,
  referral_status text,
  applied_on text,
  next_follow_up text,
  notes text,
  job_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, job_key)
);

create table if not exists public.chats (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null default '',
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  turns jsonb not null default '[]'::jsonb
);
create index if not exists chats_user_id_idx on public.chats (user_id);

create table if not exists public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  month text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  cents int not null default 0 check (cents >= 0),
  primary key (user_id, month)
);

-- ---------------------------------------------------------------------------
-- Keep updated_at fresh
-- ---------------------------------------------------------------------------

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

drop trigger if exists pipeline_items_touch on public.pipeline_items;
create trigger pipeline_items_touch before update on public.pipeline_items
  for each row execute function public.touch_updated_at();

drop trigger if exists chats_touch on public.chats;
create trigger chats_touch before update on public.chats
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Invite gate: reject sign-ups whose email is not in invites (case-insensitive)
-- ---------------------------------------------------------------------------

create or replace function public.enforce_invite()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is null or not exists (
    select 1 from public.invites i where i.email = lower(new.email)
  ) then
    raise exception 'This email has not been invited.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_invite() from public, anon, authenticated;

create or replace trigger enforce_invite_on_signup before insert on auth.users
  for each row execute function public.enforce_invite();

-- True while the signed-in user's email is still in invites (revocation check).
create or replace function public.is_invited()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users u
    join public.invites i on i.email = lower(u.email)
    where u.id = auth.uid()
  );
$$;

revoke all on function public.is_invited() from public, anon;
grant execute on function public.is_invited() to authenticated;

-- ---------------------------------------------------------------------------
-- AI usage: reserve before a call, settle after it
-- ---------------------------------------------------------------------------

-- Old caller-identity signatures, if an earlier version of this file was applied.
drop function if exists public.reserve_ai_usage(int, int, int);
drop function if exists public.settle_ai_usage(int, int);

-- Atomic: a transaction-level advisory lock per month serializes reservations, so the
-- per-user cap and the all-user ceiling are both checked against current totals.
-- REPLACED by 0009_retired_usage.sql (the ceiling also counts deleted accounts' spend). If you re-run
-- this file, run 0009 again right after it.
create or replace function public.reserve_ai_usage(p_user_id uuid, est_cents int, per_user_cap int, ceiling int)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  m text := to_char(now() at time zone 'utc', 'YYYY-MM');
  total bigint;
  touched int;
begin
  if p_user_id is null or est_cents is null or per_user_cap is null or ceiling is null then
    return false;
  end if;
  if est_cents < 0 or per_user_cap <= 0 or est_cents > per_user_cap then
    return false;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('ai_usage:' || m, 0));

  select coalesce(sum(cents), 0) into total from public.ai_usage where month = m;
  if total + est_cents > ceiling then
    return false;
  end if;

  insert into public.ai_usage as u (user_id, month, cents)
  values (p_user_id, m, est_cents)
  on conflict (user_id, month) do update
    set cents = u.cents + excluded.cents
    where u.cents::bigint + excluded.cents <= per_user_cap;
  get diagnostics touched = row_count;
  return touched > 0;
end;
$$;

-- Returns the unused part of a reservation. actual is clamped to [0, reserved] and the
-- result to int4, so settling can never raise usage above the reservation or below zero.
create or replace function public.settle_ai_usage(p_user_id uuid, reserved int, actual int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m text := to_char(now() at time zone 'utc', 'YYYY-MM');
  r int := greatest(coalesce(reserved, 0), 0);
  a int := least(greatest(coalesce(actual, 0), 0), r);
begin
  if p_user_id is null or r = a then
    return;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('ai_usage:' || m, 0));
  update public.ai_usage
    set cents = greatest(cents - (r - a), 0)
    where user_id = p_user_id and month = m;
end;
$$;

-- Server-only: p_user_id is caller-supplied, so these must never be callable with a user's own
-- token (a user could reset their usage, probe the global total, or inflate it to switch AI off
-- for everyone). Only the service-role key, held by the server, can execute them.
revoke all on function public.reserve_ai_usage(uuid, int, int, int) from public, anon, authenticated;
revoke all on function public.settle_ai_usage(uuid, int, int) from public, anon, authenticated;
grant execute on function public.reserve_ai_usage(uuid, int, int, int) to service_role;
grant execute on function public.settle_ai_usage(uuid, int, int) to service_role;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.invites enable row level security;
alter table public.audit_log enable row level security;
alter table public.profiles enable row level security;
alter table public.pipeline_items enable row level security;
alter table public.chats enable row level security;
alter table public.ai_usage enable row level security;

-- Table privileges: start from nothing for the API roles, then grant back only what is needed.
revoke all on public.invites, public.audit_log, public.profiles, public.pipeline_items,
  public.chats, public.ai_usage from anon, authenticated;

grant select, insert, update, delete on public.profiles, public.pipeline_items, public.chats to authenticated;
grant usage, select on sequence public.pipeline_items_id_seq to authenticated;
grant select on public.ai_usage to authenticated;
-- invites and audit_log: no grants to anon/authenticated and no policies. Only the service role uses them.

-- service_role: this project does not give it default privileges on new public tables, so grant
-- them explicitly. (service_role bypasses RLS but still needs table privileges.) The auth schema
-- needs nothing here: the admin API runs inside GoTrue, and the invite trigger is security definer.
grant usage on schema public to service_role;
grant all on public.profiles, public.pipeline_items, public.chats, public.invites,
  public.ai_usage, public.audit_log to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Friend tables: own rows only, for every operation, checked on read and on write.
drop policy if exists profiles_select on public.profiles;
drop policy if exists profiles_insert on public.profiles;
drop policy if exists profiles_update on public.profiles;
drop policy if exists profiles_delete on public.profiles;
create policy profiles_select on public.profiles for select to authenticated using (user_id = auth.uid());
create policy profiles_insert on public.profiles for insert to authenticated with check (user_id = auth.uid());
create policy profiles_update on public.profiles for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy profiles_delete on public.profiles for delete to authenticated using (user_id = auth.uid());

drop policy if exists pipeline_items_select on public.pipeline_items;
drop policy if exists pipeline_items_insert on public.pipeline_items;
drop policy if exists pipeline_items_update on public.pipeline_items;
drop policy if exists pipeline_items_delete on public.pipeline_items;
create policy pipeline_items_select on public.pipeline_items for select to authenticated using (user_id = auth.uid());
create policy pipeline_items_insert on public.pipeline_items for insert to authenticated with check (user_id = auth.uid());
create policy pipeline_items_update on public.pipeline_items for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy pipeline_items_delete on public.pipeline_items for delete to authenticated using (user_id = auth.uid());

drop policy if exists chats_select on public.chats;
drop policy if exists chats_insert on public.chats;
drop policy if exists chats_update on public.chats;
drop policy if exists chats_delete on public.chats;
create policy chats_select on public.chats for select to authenticated using (user_id = auth.uid());
create policy chats_insert on public.chats for insert to authenticated with check (user_id = auth.uid());
create policy chats_update on public.chats for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy chats_delete on public.chats for delete to authenticated using (user_id = auth.uid());

-- ai_usage: read own row only. Writes happen only through reserve_ai_usage / settle_ai_usage (service role).
drop policy if exists ai_usage_select on public.ai_usage;
create policy ai_usage_select on public.ai_usage for select to authenticated using (user_id = auth.uid());
