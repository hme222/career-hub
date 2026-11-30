-- 0008_voice_learning.sql
-- A friend's own "learn from approved drafts" setting: when on, the last few drafts and cover letters she approved
-- are passed to the model as tone references, alongside her writing sample. Off by default.
-- Paste this whole file into the Supabase SQL editor and run it once. It is safe to run again.
-- Run it after 0001_hosted.sql (it reuses touch_updated_at from that file).
-- A table of its own rather than a column on voice_samples: voice_samples.sample is not null, and a friend
-- must be able to turn learning on without a sample.
-- One row per user; no row means off. Deleting the account deletes the row (cascade from auth.users), so
-- delete_self (0002) needs no change.
-- authenticated can read, write and remove its own row; service_role gets select and delete (admin delete-user).

create table if not exists public.voice_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  learn_from_approved boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.voice_settings enable row level security;

drop trigger if exists voice_settings_touch on public.voice_settings;
create trigger voice_settings_touch before update on public.voice_settings
  for each row execute function public.touch_updated_at();

revoke all on public.voice_settings from anon, authenticated, service_role;
grant select, delete on public.voice_settings to authenticated;
grant insert (user_id, learn_from_approved) on public.voice_settings to authenticated;
grant update (learn_from_approved) on public.voice_settings to authenticated;
-- service_role bypasses RLS but still needs privileges: the owner-run admin CLI reads and deletes a user's setting.
grant select, delete on public.voice_settings to service_role;

drop policy if exists voice_settings_select on public.voice_settings;
drop policy if exists voice_settings_insert on public.voice_settings;
drop policy if exists voice_settings_update on public.voice_settings;
drop policy if exists voice_settings_delete on public.voice_settings;
create policy voice_settings_select on public.voice_settings for select to authenticated using (user_id = auth.uid());
create policy voice_settings_insert on public.voice_settings for insert to authenticated with check (user_id = auth.uid());
create policy voice_settings_update on public.voice_settings for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy voice_settings_delete on public.voice_settings for delete to authenticated using (user_id = auth.uid());
