-- 0005_voice_samples.sql
-- A friend's own writing sample (up to 3000 characters), used only to match the tone of follow-up drafts.
-- Paste this whole file into the Supabase SQL editor and run it once. It is safe to run again.
-- Run it after 0001_hosted.sql (it reuses touch_updated_at from that file).
-- One row per user. Deleting the account deletes the row (cascade from auth.users), so delete_self needs no change.
-- authenticated can read, write and remove its own row; service_role gets select and delete (admin delete-user).

create table if not exists public.voice_samples (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- 3000 matches MAX_VOICE_CHARS in src/lib/stores/types.ts.
  sample text not null check (char_length(sample) <= 3000),
  updated_at timestamptz not null default now()
);

alter table public.voice_samples enable row level security;

drop trigger if exists voice_samples_touch on public.voice_samples;
create trigger voice_samples_touch before update on public.voice_samples
  for each row execute function public.touch_updated_at();

revoke all on public.voice_samples from anon, authenticated, service_role;
grant select, delete on public.voice_samples to authenticated;
grant insert (user_id, sample) on public.voice_samples to authenticated;
grant update (sample) on public.voice_samples to authenticated;
-- service_role bypasses RLS but still needs privileges: the owner-run admin CLI reads and deletes a user's sample.
grant select, delete on public.voice_samples to service_role;

drop policy if exists voice_samples_select on public.voice_samples;
drop policy if exists voice_samples_insert on public.voice_samples;
drop policy if exists voice_samples_update on public.voice_samples;
drop policy if exists voice_samples_delete on public.voice_samples;
create policy voice_samples_select on public.voice_samples for select to authenticated using (user_id = auth.uid());
create policy voice_samples_insert on public.voice_samples for insert to authenticated with check (user_id = auth.uid());
create policy voice_samples_update on public.voice_samples for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy voice_samples_delete on public.voice_samples for delete to authenticated using (user_id = auth.uid());
