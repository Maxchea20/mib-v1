-- =====================================================================
-- PAGE POSTS (who made each Facebook group post: your profile or your page)
--
-- What this does:
--   Adds one column, posted_as, to public.facebook_posts:
--     'profile'  posted by Woody as your personal profile (every post so far)
--     'page'     posted by Patty as your page
--   A post can only be deleted by whoever made it, so MIB needs to know.
--
-- Safe to run: it only ADDS a column; existing rows become 'profile'.
-- Running it twice does no harm. Access rules are unchanged.
-- =====================================================================

alter table public.facebook_posts
  add column if not exists posted_as text not null default 'profile'
  check (posted_as in ('profile', 'page'));

-- ROLLBACK:
--   alter table public.facebook_posts drop column if exists posted_as;
