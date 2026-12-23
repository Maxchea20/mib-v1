-- =====================================================================
-- VIDEO A (Property Reel & Walkthrough): presenter photos, production jobs and scenes
--
-- What this does (it only ADDS; no existing data changes):
--   1. public.presenter_profile  ONE row (id = 1): your reference photos (paths in the private bucket).
--   2. public.video_a_jobs       one row per video you create for a listing (storyboard, status, final video).
--   3. public.video_a_scenes     one row per scene (provider task id, status, saved clip), so a scene can be
--                                retried alone and the page can be refreshed without losing progress.
--   4. a PRIVATE storage bucket "presenter" for your photos (nobody can read it without logging in).
--
-- Locked down like every other CRM table (owner only). Rollback at the bottom.
-- =====================================================================

begin;

create table if not exists public.presenter_profile (
  id          smallint primary key default 1,
  photo_paths text[] not null default '{}',
  updated_at  timestamptz not null default now(),
  constraint presenter_profile_single_row check (id = 1)
);

create table if not exists public.video_a_jobs (
  id              uuid primary key default gen_random_uuid(),
  property_id     bigint not null references public.properties(id) on delete cascade,
  status          text not null default 'draft'
                  check (status in ('draft','generating','ready_to_merge','merging','completed','failed')),
  storyboard      jsonb not null default '{}'::jsonb,
  final_video_url text,
  error_message   text,
  created_at      timestamptz not null default now(),
  completed_at    timestamptz
);
create index if not exists video_a_jobs_property_idx on public.video_a_jobs (property_id, created_at desc);

create table if not exists public.video_a_scenes (
  id               uuid primary key default gen_random_uuid(),
  job_id           uuid not null references public.video_a_jobs(id) on delete cascade,
  n                integer not null,
  spec             jsonb not null,
  status           text not null default 'pending'
                   check (status in ('pending','processing','completed','failed','merged')),
  stage            text,
  frame_url        text,
  provider         text,
  provider_task_id text,
  clip_path        text,
  attempts         integer not null default 0,
  error_message    text,
  updated_at       timestamptz not null default now(),
  unique (job_id, n)
);

do $$
declare t text;
begin
  foreach t in array array['presenter_profile','video_a_jobs','video_a_scenes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('drop policy if exists mib_owner_only on public.%I', t);
    execute format($p$create policy mib_owner_only on public.%I for all to authenticated
      using ((select auth.jwt() ->> 'is_anonymous') is distinct from 'true')
      with check ((select auth.jwt() ->> 'is_anonymous') is distinct from 'true')$p$, t);
  end loop;
end $$;

insert into storage.buckets (id, name, public)
values ('presenter', 'presenter', false)
on conflict (id) do nothing;

commit;

-- ---------------------------------------------------------------------
-- ROLLBACK (run separately if you ever want to remove it):
-- begin;
-- drop table if exists public.video_a_scenes;
-- drop table if exists public.video_a_jobs;
-- drop table if exists public.presenter_profile;
-- commit;
-- (delete the "presenter" bucket from Storage in the dashboard if you want it gone)
