-- 0009_retired_usage.sql
-- Keeps a deleted account's AI spend in the monthly ceiling.
-- Before this file, deleting an account (delete_self, the admin delete-user command, or the cascade
-- from auth.users) removed that user's ai_usage rows, so the all-friends monthly ceiling forgot money
-- already spent on the owner's key. Now every deleted ai_usage row is folded into a per-month total
-- that holds no user id, and reserve_ai_usage counts it toward the ceiling.
-- Paste this whole file into the Supabase SQL editor and run it once. It is safe to run again.
-- Run it after 0001_hosted.sql (it replaces reserve_ai_usage from that file; the signature, return
-- type and grants are unchanged). If you ever re-run 0001, run this file again right after it:
-- 0001's older reserve_ai_usage ignores deleted accounts' spend.

create table if not exists public.ai_usage_retired (
  month text primary key check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  cents bigint not null default 0 check (cents >= 0)
);

alter table public.ai_usage_retired enable row level security;
-- No policies: friends never read or write it. Only the security-definer functions below and the
-- owner's own server-side key (service role) touch it: select for the admin `usage` command, update
-- so the dev-only database tests can put the month's total back the way they found it. No insert or
-- delete: a row cannot be removed, only adjusted by the owner.
revoke all on public.ai_usage_retired from public, anon, authenticated, service_role;
grant select, update on public.ai_usage_retired to service_role;

-- Fold each deleted ai_usage row into the month's retired total. Runs for every delete path,
-- including ON DELETE CASCADE from auth.users. Holds the same per-month lock as reserve/settle so a
-- reservation never reads the month while a delete is half-moved.
create or replace function public.retire_ai_usage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.cents > 0 then
    perform pg_advisory_xact_lock(hashtextextended('ai_usage:' || old.month, 0));
    insert into public.ai_usage_retired as r (month, cents)
    values (old.month, old.cents)
    on conflict (month) do update set cents = r.cents + excluded.cents;
  end if;
  return old;
end;
$$;

revoke all on function public.retire_ai_usage() from public, anon, authenticated, service_role;

create or replace trigger ai_usage_retire
  after delete on public.ai_usage
  for each row execute function public.retire_ai_usage();

-- TRUNCATE skips row triggers, so nobody may truncate ai_usage (it would erase spend without folding it).
revoke truncate on public.ai_usage from service_role;

-- Same as 0001 except the ceiling now also counts the month's retired spend, read in the same
-- statement as live usage.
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

  select coalesce((select sum(cents) from public.ai_usage where month = m), 0)
       + coalesce((select cents from public.ai_usage_retired where month = m), 0)
    into total;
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

revoke all on function public.reserve_ai_usage(uuid, int, int, int) from public, anon, authenticated;
grant execute on function public.reserve_ai_usage(uuid, int, int, int) to service_role;
