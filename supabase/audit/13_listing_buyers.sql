-- =====================================================================
-- LISTING BUYERS (manual contact <-> listing links, Buyer side)
--
-- What this does:
--   Creates public.listing_buyers: one row each time you link a contact to a
--   listing AS A BUYER on the contact page. The OWNER side needs nothing new:
--   it is the existing properties.owner_id column (one owner per listing).
--
-- Safe to run: it only ADDS one new table. No existing data changes, and
-- running it twice does no harm.
-- Same lock-down as the other CRM tables (03_enable_rls.sql / 07_share_log.sql):
--   logged-out visitors get nothing, the logged-in owner gets normal access.
--   Nothing here is ever shown on the public website.
-- If a contact or a listing is deleted, its links go with it (cascade).
-- Rollback is at the bottom of this file.
-- =====================================================================

begin;

create table if not exists public.listing_buyers (
  contact_id  bigint not null references public.buyers (id)     on delete cascade,
  property_id bigint not null references public.properties (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (contact_id, property_id)
);

-- "which contacts are buyers of this listing" (the listing page)
create index if not exists listing_buyers_property_idx on public.listing_buyers (property_id);

alter table public.listing_buyers enable row level security;

revoke all on public.listing_buyers from anon;
revoke truncate, references, trigger on public.listing_buyers from authenticated;

drop policy if exists mib_owner_only on public.listing_buyers;
create policy mib_owner_only on public.listing_buyers
  for all to authenticated
  using      ((select auth.jwt() ->> 'is_anonymous') is distinct from 'true')
  with check ((select auth.jwt() ->> 'is_anonymous') is distinct from 'true');

commit;

-- CHECK (should list the table with rowsecurity = true):
--   select tablename, rowsecurity from pg_tables where tablename = 'listing_buyers';

-- ROLLBACK (only if you ever want to remove it; owner links are NOT affected):
--   drop table if exists public.listing_buyers;
