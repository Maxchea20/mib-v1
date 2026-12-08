-- =====================================================================
-- LISTING TRANSLATIONS (Bahasa Malaysia and Chinese for each listing)
--
-- What this does:
--   1. Adds columns to public.properties for the BM and Chinese version of each
--      listing's title, description and highlights, plus when it was translated.
--      MIB fills them (Listings > Translations). They start empty.
--   2. Re-creates the public view public_listings with those new columns added
--      at the END. Every existing column stays exactly as it was, so the website
--      keeps working. Nothing private is added: only the translated text.
--
-- Safe to run: it only ADDS columns and re-creates one view. No existing data
-- changes, and running it twice does no harm.
-- Rollback is at the bottom of this file.
-- =====================================================================

begin;

alter table public.properties
  add column if not exists title_ms          text,
  add column if not exists title_zh          text,
  add column if not exists description_ms    text,
  add column if not exists description_zh    text,
  add column if not exists highlights_ms     text[],
  add column if not exists highlights_zh     text[],
  add column if not exists translated_at     timestamptz,
  add column if not exists translated_hash   text;   -- fingerprint of the English that was translated

create or replace view public.public_listings
with (security_invoker = false) as
select
  p.id,
  p.title,
  p.headline,
  p.category,
  p.purpose,
  p.price,
  p.status,
  p.area,
  p.city,
  p.state,
  p.property_type,
  p.property_sub_type,
  p.unit_type,
  p.bedrooms,
  p.bathrooms,
  p.built_up,
  p.land_size,
  p.tenure,
  p.title_type,
  p.furnishing,
  p.parking_spaces,
  p.facing,
  p.land_type,
  p.description,
  p.highlights,
  -- new: the translated text (public, like the English it comes from)
  p.title_ms,
  p.title_zh,
  p.description_ms,
  p.description_zh,
  p.highlights_ms,
  p.highlights_zh
from public.properties p
where p.is_public = true
  and p.status in ('Available', 'Booked');

commit;

-- CHECK (should list the six new columns at the end):
--   select column_name from information_schema.columns
--   where table_schema = 'public' and table_name = 'public_listings' order by ordinal_position;

-- ---------------------------------------------------------------------
-- ROLLBACK (run separately if needed): puts the view back as it was and
-- removes the columns (the translated text is deleted; English is untouched).
-- begin;
-- create or replace view public.public_listings with (security_invoker = false) as
--   select p.id, p.title, p.headline, p.category, p.purpose, p.price, p.status, p.area, p.city, p.state,
--          p.property_type, p.property_sub_type, p.unit_type, p.bedrooms, p.bathrooms, p.built_up, p.land_size,
--          p.tenure, p.title_type, p.furnishing, p.parking_spaces, p.facing, p.land_type, p.description, p.highlights
--   from public.properties p where p.is_public = true and p.status in ('Available', 'Booked');
-- alter table public.properties
--   drop column if exists title_ms, drop column if exists title_zh, drop column if exists description_ms,
--   drop column if exists description_zh, drop column if exists highlights_ms, drop column if exists highlights_zh,
--   drop column if exists translated_at, drop column if exists translated_hash;
-- commit;
-- ---------------------------------------------------------------------
