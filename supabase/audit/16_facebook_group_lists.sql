-- =====================================================================
-- FACEBOOK GROUP LISTS (your favourite groups, saved by name)
--
-- What this does:
--   Creates public.facebook_group_lists. On the Marketing page you tick groups, type a
--   name ("Ipoh Chinese Direct") and press Save list. Later one tap ticks the same groups.
--
-- Safe to run: it only ADDS one new table. No existing data changes, and running it
-- twice does no harm. Same lock-down as the other CRM tables (logged-in owner only).
-- Rollback is at the bottom of this file.
-- =====================================================================

begin;

create table if not exists public.facebook_group_lists (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 60),
  group_ids   text[] not null default '{}',
  created_at  timestamptz not null default now()
);

create unique index if not exists facebook_group_lists_name_idx on public.facebook_group_lists (lower(btrim(name)));

alter table public.facebook_group_lists enable row level security;

revoke all on public.facebook_group_lists from anon;
revoke truncate, references, trigger on public.facebook_group_lists from authenticated;

drop policy if exists mib_owner_only on public.facebook_group_lists;
create policy mib_owner_only on public.facebook_group_lists
  for all to authenticated
  using      ((select auth.jwt() ->> 'is_anonymous') is distinct from 'true')
  with check ((select auth.jwt() ->> 'is_anonymous') is distinct from 'true');

commit;

-- ROLLBACK (removes the saved lists only; the groups themselves are not touched):
--   drop table if exists public.facebook_group_lists;
