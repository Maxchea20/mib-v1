-- =====================================================================
-- CALENDAR TICKS (the tick boxes on the Posting calendar)
--
-- What this does:
--   Creates public.calendar_ticks. When you tick a box on the Posting calendar
--   ("I posted this" or, for a future day, "I scheduled this"), one row is saved here:
--   which day, which item (reel:123, groups:123 or idea:key) and whether it was posted
--   or scheduled. The calendar uses it to keep ticked items on their day and to plan the
--   next days around them.
--
-- Safe to run: it only ADDS one new table. No existing data changes, and running it
-- twice does no harm. Same lock-down as the other CRM tables (logged-in owner only).
-- Rollback is at the bottom of this file.
-- =====================================================================

begin;

create table if not exists public.calendar_ticks (
  id          bigint generated always as identity primary key,
  day         date   not null,                       -- the calendar day (Malaysia date)
  item_key    text   not null check (char_length(item_key) between 3 and 80),
  status      text   not null default 'posted' check (status in ('posted', 'scheduled')),
  created_at  timestamptz not null default now()
);

create unique index if not exists calendar_ticks_day_item_idx on public.calendar_ticks (day, item_key);
create index if not exists calendar_ticks_day_idx on public.calendar_ticks (day);

alter table public.calendar_ticks enable row level security;

revoke all on public.calendar_ticks from anon;
revoke truncate, references, trigger on public.calendar_ticks from authenticated;

drop policy if exists mib_owner_only on public.calendar_ticks;
create policy mib_owner_only on public.calendar_ticks
  for all to authenticated
  using      ((select auth.jwt() ->> 'is_anonymous') is distinct from 'true')
  with check ((select auth.jwt() ->> 'is_anonymous') is distinct from 'true');

commit;

-- ROLLBACK (removes the ticks only; listings and posts are not touched):
--   drop table if exists public.calendar_ticks;
