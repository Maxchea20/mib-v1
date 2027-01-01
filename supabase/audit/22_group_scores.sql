-- =====================================================================
-- BEST GROUPS: the usual number of views of a post in each Facebook group
--
-- What this does:
--   Adds one read-only function, public.facebook_group_scores(). For every switched-on group it
--   gives the middle (median) views of the posts of the last 60 days, separately for the profile
--   and the page. Each post counts once, with its newest reading, and only when that reading was
--   at least 2 days after posting (posts get almost all their views in the first 2 to 3 days).
--   The posting screen uses it for the "Select best 30" button.
--
-- Safe to run: it only ADDS a function. No table and no data changes; running it twice does no harm.
-- It runs with the caller's own rights, so the tables' owner-only rules still apply.
-- Rollback: drop function if exists public.facebook_group_scores();
-- =====================================================================

create or replace function public.facebook_group_scores()
returns table (group_id uuid, posted_as text, posts integer, typical_views integer)
language sql
stable
security invoker
set search_path = ''
as $$
  with latest as (
    select distinct on (s.post_key)
           s.group_id as fb_group, s.posted_as, s.views, s.facebook_post_id, s.posted_at, s.read_at
      from public.facebook_post_stats s
     where s.posted_at > now() - interval '60 days'
     order by s.post_key, s.read_on desc
  ),
  scores as (
    select l.fb_group, l.posted_as, count(*)::int as posts,
           round(percentile_cont(0.5) within group (order by l.views))::int as typical_views
      from latest l
     where l.read_at - l.posted_at >= interval '2 days'
     group by l.fb_group, l.posted_as
  ),
  -- Some group links carry a name instead of Facebook's number: the group's own posts tell which number it is.
  by_link as (
    select p.group_url, mode() within group (order by l.fb_group) as fb_group
      from latest l
      join public.facebook_posts p on p.id = l.facebook_post_id
     group by p.group_url
  )
  select g.id, s.posted_as, s.posts, s.typical_views
    from public.facebook_groups g
    left join by_link b on b.group_url = g.group_url
    join scores s
      on s.fb_group = coalesce(substring(g.group_url from '/groups/([0-9]+)(?:[/?#]|$)'), b.fb_group)
   where g.is_active;
$$;

revoke all on function public.facebook_group_scores() from public, anon;
grant execute on function public.facebook_group_scores() to authenticated;
