-- 0007_mock_interviews.sql
-- Practice interviews on a job: the questions Claude asked, the friend's answers, and the feedback at the end.
-- Nothing is sent anywhere: the friend practises in the hub and reads the feedback.
-- Paste this whole file into the Supabase SQL editor and run it once. It is safe to run again.
-- Run it after 0001_hosted.sql (touch_updated_at) and 0003_job_notes.sql (the (id, user_id) unique index on pipeline_items).
-- Deleting the account deletes the interviews (cascade from auth.users and from pipeline_items), so delete_self (0002) needs no change.
-- service_role gets select and delete on mock_interviews (admin delete-user). Nobody can delete through the app.

create table if not exists public.mock_interviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  pipeline_id bigint not null,
  -- An array of {"role": "interviewer" | "candidate", "text": string}; the app caps each turn's text.
  transcript jsonb not null default '[]'::jsonb,
  -- Always the number of turns in transcript. The app writes only where turn_count still equals the length it read,
  -- so two tabs answering at once cannot silently drop a turn: the slower one matches no row and is told to reload.
  turn_count integer not null default 0,
  done boolean not null default false,
  -- 4000 matches MAX_FEEDBACK_CHARS in src/lib/stores/types.ts.
  feedback text check (char_length(feedback) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint mock_interviews_transcript_array_check check (jsonb_typeof(transcript) = 'array'),
  -- 14 = 2 * MAX_QUESTIONS + 2 (src/lib/stores/types.ts), and a byte ceiling well above 6 answers of 2000 characters.
  constraint mock_interviews_transcript_size_check check (
    case when jsonb_typeof(transcript) = 'array'
      then jsonb_array_length(transcript) <= 14 and octet_length(transcript::text) <= 200000
      else false end
  ),
  constraint mock_interviews_turn_count_check check (
    case when jsonb_typeof(transcript) = 'array' then turn_count = jsonb_array_length(transcript) else false end
  ),
  -- Feedback is set when, and only when, the interview is done.
  constraint mock_interviews_feedback_done_check check (done = (feedback is not null)),
  -- (pipeline_id, user_id) must exist together in pipeline_items, so an interview cannot point at someone else's job.
  constraint mock_interviews_pipeline_owner_fk foreign key (pipeline_id, user_id)
    references public.pipeline_items (id, user_id) on delete cascade
);
create index if not exists mock_interviews_user_pipeline_idx on public.mock_interviews (user_id, pipeline_id, created_at desc);

drop trigger if exists mock_interviews_touch on public.mock_interviews;
create trigger mock_interviews_touch before update on public.mock_interviews
  for each row execute function public.touch_updated_at();

-- A finished interview is final: no more turns, no new feedback, no reopening.
create or replace function public.mock_interviews_lock_done()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.done then
    raise exception 'mock interview is finished' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists mock_interviews_lock_done on public.mock_interviews;
create trigger mock_interviews_lock_done before update on public.mock_interviews
  for each row execute function public.mock_interviews_lock_done();

alter table public.mock_interviews enable row level security;

revoke all on public.mock_interviews from anon, authenticated, service_role;
-- insert: user_id and pipeline_id only, so a new interview always starts empty and open.
grant select on public.mock_interviews to authenticated;
grant insert (user_id, pipeline_id) on public.mock_interviews to authenticated;
grant update (transcript, turn_count, done, feedback) on public.mock_interviews to authenticated;
-- service_role bypasses RLS but still needs privileges: the owner-run admin CLI reads and deletes a user's interviews.
grant select, delete on public.mock_interviews to service_role;

drop policy if exists mock_interviews_select on public.mock_interviews;
drop policy if exists mock_interviews_insert on public.mock_interviews;
drop policy if exists mock_interviews_update on public.mock_interviews;
create policy mock_interviews_select on public.mock_interviews for select to authenticated using (user_id = auth.uid());
create policy mock_interviews_insert on public.mock_interviews for insert to authenticated with check (user_id = auth.uid());
create policy mock_interviews_update on public.mock_interviews for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
