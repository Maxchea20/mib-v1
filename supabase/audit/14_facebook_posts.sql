-- =====================================================================
-- FACEBOOK POSTS (a record of every Facebook group post, with its link)
--
-- What this does:
--   Creates public.facebook_posts. Woody writes one row each time a Facebook group
--   post goes out (which listing, which group, the post's own link, when). The MIB
--   page "Old Facebook posts" lists the ones older than 14 days so you can tick them
--   and send a delete job back to Woody.
--
-- Safe to run: it only ADDS one new table. No existing data changes, and
-- running it twice does no harm.
-- Same lock-down as the other CRM tables: logged-out visitors get nothing, the
-- logged-in owner gets normal access. Never shown on the public website.
-- Rollback is at the bottom of this file.
-- =====================================================================

begin;

create table if not exists public.facebook_posts (
  id          bigint generated always as identity primary key,
  listing_id  bigint references public.properties (id) on delete set null,
  group_url   text not null,
  post_url    text,                      -- null when Facebook held the post or the link was not found
  status      text not null default 'posted'
              check (status in ('posted', 'pending', 'removing', 'removed', 'remove_failed')),
  job_id      text,                      -- the desktop_jobs row that made the post
  posted_at   timestamptz not null default now(),
  removed_at  timestamptz,
  error       text,
  created_at  timestamptz not null default now()
);

create index if not exists facebook_posts_status_posted_idx on public.facebook_posts (status, posted_at);
create index if not exists facebook_posts_listing_idx on public.facebook_posts (listing_id);

alter table public.facebook_posts enable row level security;

revoke all on public.facebook_posts from anon;
revoke truncate, references, trigger on public.facebook_posts from authenticated;

drop policy if exists mib_owner_only on public.facebook_posts;
create policy mib_owner_only on public.facebook_posts
  for all to authenticated
  using      ((select auth.jwt() ->> 'is_anonymous') is distinct from 'true')
  with check ((select auth.jwt() ->> 'is_anonymous') is distinct from 'true');

commit;

-- ROLLBACK (removes the table and its records; Facebook itself is not touched):
--   drop table if exists public.facebook_posts;
