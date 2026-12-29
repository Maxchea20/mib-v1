-- =====================================================================
-- FACEBOOK POST NUMBERS (views and comments of every group post, over time)
--
-- What this does:
--   Creates public.facebook_post_stats. Once a night Woody and Patty look at Facebook's
--   own list of your group posts and save the views and comments of each one here:
--   on the day it was posted, and again 1, 3 and 7 days later. With the listing and the
--   group in the same row, groups and listing types can be compared later.
--
-- Safe to run: it only ADDS one new table. No existing data changes, and
-- running it twice does no harm.
-- Same lock-down as the other CRM tables: logged-out visitors get nothing, the
-- logged-in owner gets normal access. Never shown on the public website.
-- Rollback is at the bottom of this file.
-- =====================================================================

begin;

create table if not exists public.facebook_post_stats (
  id                bigint generated always as identity primary key,
  post_key          text not null,          -- "<group>/<post>" from the post's link
  post_url          text not null,
  group_id          text not null,          -- Facebook's number for the group
  group_name        text,
  posted_as         text not null check (posted_as in ('profile', 'page')),
  posted_at         timestamptz not null,   -- when it went up (for a held post: when it was approved)
  facebook_post_id  bigint references public.facebook_posts (id) on delete set null,
  listing_id        bigint references public.properties (id) on delete set null,
  read_on           date not null,          -- which night's reading
  read_at           timestamptz not null default now(),
  views             integer not null check (views >= 0),
  comments          integer check (comments >= 0),
  unique (post_key, read_on)
);

create index if not exists facebook_post_stats_read_idx on public.facebook_post_stats (posted_as, read_on);
create index if not exists facebook_post_stats_listing_idx on public.facebook_post_stats (listing_id);
create index if not exists facebook_post_stats_post_idx on public.facebook_post_stats (facebook_post_id);

alter table public.facebook_post_stats enable row level security;

revoke all on public.facebook_post_stats from anon;
revoke truncate, references, trigger on public.facebook_post_stats from authenticated;

drop policy if exists mib_owner_only on public.facebook_post_stats;
create policy mib_owner_only on public.facebook_post_stats
  for all to authenticated
  using      ((select auth.jwt() ->> 'is_anonymous') is distinct from 'true')
  with check ((select auth.jwt() ->> 'is_anonymous') is distinct from 'true');

commit;

-- ROLLBACK (removes the table and its numbers; Facebook itself is not touched):
--   drop table if exists public.facebook_post_stats;
