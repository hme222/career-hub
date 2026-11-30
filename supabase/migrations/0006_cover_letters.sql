-- 0006_cover_letters.sql
-- Cover letter drafts on a job: written by the model, then edited and approved by the friend.
-- Same states and rules as follow_up_drafts (0004): a letter is `draft` or `approved`, never "sent",
-- because the app never sends anything. A separate table, so 0004 (already applied) is not changed.
-- Paste this whole file into the Supabase SQL editor and run it once. It is safe to run again.
-- Run it after 0003_job_notes.sql (it needs the (id, user_id) unique index that file adds on pipeline_items).
-- Deleting the account deletes the letters (cascade from auth.users and from pipeline_items), so delete_self needs no change.
-- service_role gets select and delete on cover_letters (admin delete-user). Nobody can delete through the app.

create table if not exists public.cover_letters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  pipeline_id bigint not null,
  -- 8000 matches MAX_COVER_LETTER_CHARS in src/lib/stores/types.ts.
  body text not null check (char_length(body) <= 8000),
  status text not null default 'draft' check (status in ('draft', 'approved')),
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  -- approved_at is set when, and only when, the status is approved; an approved letter has text to approve.
  constraint cover_letters_approved_at_check check ((status = 'approved') = (approved_at is not null)),
  constraint cover_letters_approved_body_check check (status <> 'approved' or char_length(btrim(body)) > 0),
  -- (pipeline_id, user_id) must exist together in pipeline_items, so a letter cannot point at someone else's job.
  constraint cover_letters_pipeline_owner_fk foreign key (pipeline_id, user_id)
    references public.pipeline_items (id, user_id) on delete cascade
);
create index if not exists cover_letters_user_pipeline_idx on public.cover_letters (user_id, pipeline_id, created_at desc);

alter table public.cover_letters enable row level security;

revoke all on public.cover_letters from anon, authenticated, service_role;
-- insert: user_id, pipeline_id and body only, so a new letter always starts as `draft` with no approval stamp.
grant select on public.cover_letters to authenticated;
grant insert (user_id, pipeline_id, body) on public.cover_letters to authenticated;
grant update (body, status, approved_at) on public.cover_letters to authenticated;
-- service_role bypasses RLS but still needs privileges: the owner-run admin CLI reads and deletes a user's letters.
grant select, delete on public.cover_letters to service_role;

drop policy if exists cover_letters_select on public.cover_letters;
drop policy if exists cover_letters_insert on public.cover_letters;
drop policy if exists cover_letters_update on public.cover_letters;
create policy cover_letters_select on public.cover_letters for select to authenticated using (user_id = auth.uid());
create policy cover_letters_insert on public.cover_letters for insert to authenticated with check (user_id = auth.uid());
create policy cover_letters_update on public.cover_letters for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
