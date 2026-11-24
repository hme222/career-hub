-- 0004_follow_up_drafts.sql
-- Follow-up message drafts on a job: written by the model, then edited and approved by the friend.
-- The app never sends anything, so there is no "sent" status: a draft is `draft` or `approved`.
-- Paste this whole file into the Supabase SQL editor and run it once. It is safe to run again.
-- Run it after 0003_job_notes.sql (it needs the (id, user_id) unique index that file adds on pipeline_items).
-- service_role gets select and delete on follow_up_drafts (admin delete-user). Nobody can delete through the app.

create table if not exists public.follow_up_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  pipeline_id bigint not null,
  -- 4000 matches MAX_DRAFT_CHARS in src/lib/stores/types.ts.
  body text not null check (char_length(body) <= 4000),
  status text not null default 'draft' check (status in ('draft', 'approved')),
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  -- approved_at is set when, and only when, the status is approved; an approved draft has text to approve.
  constraint follow_up_drafts_approved_at_check check ((status = 'approved') = (approved_at is not null)),
  constraint follow_up_drafts_approved_body_check check (status <> 'approved' or char_length(btrim(body)) > 0),
  -- (pipeline_id, user_id) must exist together in pipeline_items, so a draft cannot point at someone else's job.
  constraint follow_up_drafts_pipeline_owner_fk foreign key (pipeline_id, user_id)
    references public.pipeline_items (id, user_id) on delete cascade
);
create index if not exists follow_up_drafts_user_pipeline_idx on public.follow_up_drafts (user_id, pipeline_id, created_at desc);

alter table public.follow_up_drafts enable row level security;

revoke all on public.follow_up_drafts from anon, authenticated, service_role;
-- insert: user_id, pipeline_id and body only, so a new draft always starts as `draft` with no approval stamp.
grant select on public.follow_up_drafts to authenticated;
grant insert (user_id, pipeline_id, body) on public.follow_up_drafts to authenticated;
grant update (body, status, approved_at) on public.follow_up_drafts to authenticated;
-- service_role bypasses RLS but still needs privileges: the owner-run admin CLI reads and deletes a user's drafts.
grant select, delete on public.follow_up_drafts to service_role;

drop policy if exists follow_up_drafts_select on public.follow_up_drafts;
drop policy if exists follow_up_drafts_insert on public.follow_up_drafts;
drop policy if exists follow_up_drafts_update on public.follow_up_drafts;
create policy follow_up_drafts_select on public.follow_up_drafts for select to authenticated using (user_id = auth.uid());
create policy follow_up_drafts_insert on public.follow_up_drafts for insert to authenticated with check (user_id = auth.uid());
create policy follow_up_drafts_update on public.follow_up_drafts for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
