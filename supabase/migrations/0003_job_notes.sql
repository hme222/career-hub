-- 0003_job_notes.sql
-- Interview and call notes on a job: raw text, a model-written summary and a next-focus line.
-- Paste this whole file into the Supabase SQL editor and run it once. It is safe to run again.
-- Run it after 0001_hosted.sql. service_role gets select and delete on job_notes (admin delete-user).

-- A note may only point at a pipeline row owned by the same user. The composite foreign key below
-- needs a unique index on (id, user_id); id is already unique, so this adds no new restriction.
create unique index if not exists pipeline_items_id_user_id_key on public.pipeline_items (id, user_id);

create table if not exists public.job_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  pipeline_id bigint not null,
  raw text not null check (char_length(raw) <= 8000),
  summary text not null check (char_length(summary) <= 2000),
  next_focus text not null check (char_length(next_focus) <= 1000),
  created_at timestamptz not null default now(),
  -- (pipeline_id, user_id) must exist together in pipeline_items, so a note cannot point at someone else's job.
  constraint job_notes_pipeline_owner_fk foreign key (pipeline_id, user_id)
    references public.pipeline_items (id, user_id) on delete cascade
);
create index if not exists job_notes_user_pipeline_idx on public.job_notes (user_id, pipeline_id, created_at desc);

alter table public.job_notes enable row level security;

revoke all on public.job_notes from anon, authenticated, service_role;
grant select, insert on public.job_notes to authenticated;
-- service_role bypasses RLS but still needs privileges: the owner-run admin CLI reads and deletes a user's notes.
grant select, delete on public.job_notes to service_role;

drop policy if exists job_notes_select on public.job_notes;
drop policy if exists job_notes_insert on public.job_notes;
create policy job_notes_select on public.job_notes for select to authenticated using (user_id = auth.uid());
create policy job_notes_insert on public.job_notes for insert to authenticated with check (user_id = auth.uid());
