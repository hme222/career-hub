-- 0002_account_delete.sql
-- Lets a signed-in friend delete their own account and data in one call: select public.delete_self();
-- Paste this whole file into the Supabase SQL editor and run it. It is safe to run again.
-- Run it after 0001_hosted.sql. job_notes and follow_up_drafts are not referenced: when those tables
-- are added they cascade from the user id, which this function's last step triggers.

create or replace function public.delete_self()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  mail text;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  select lower(email) into mail from auth.users where id = uid;
  -- A stale token for an already-deleted user: nothing to delete, and no audit row.
  if not found then
    return;
  end if;

  -- Remove the invite first, so the person cannot sign in again without a fresh one.
  if mail is not null then
    delete from public.invites where email = mail;
  end if;
  delete from public.pipeline_items where user_id = uid;
  delete from public.chats where user_id = uid;
  delete from public.profiles where user_id = uid;
  delete from public.ai_usage where user_id = uid;
  delete from auth.users where id = uid;

  -- The audit row holds the user id only: no email, no values.
  insert into public.audit_log (action, subject_id) values ('self_delete', uid::text);
end;
$$;

-- A user deleting their own account is the intended caller; no one else, and no anonymous callers.
revoke all on function public.delete_self() from public, anon, service_role;
grant execute on function public.delete_self() to authenticated;
