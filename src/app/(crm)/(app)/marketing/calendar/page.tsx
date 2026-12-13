export const dynamic = "force-dynamic";

import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { calculateMatchScore } from "@/lib/matching";
import { orderedPhotoUrls, type ShareListing, type SharePhoto } from "@/lib/shareKit";
import { thumbUrlFor } from "@/lib/photoSize";
import PostCalendar, { type CalendarListing } from "@/components/marketing/PostCalendar";
import type { ShareEntry } from "@/lib/todayPlan";
import { dayKey, type CalTick, type FbEntry } from "@/lib/postCalendar";
import { startOfMyDay, DAY_MS } from "@/lib/todayPlan";

/*
| MARKETING > CALENDAR
| Plans what to post each day (reels and Facebook groups) from the Year plan and the posting history.
| Reads with the logged-in user's own access. Nothing is posted automatically.
*/

type Row = ShareListing & { id: number; property_photos?: SharePhoto[] | null; created_at?: string | null };

const nowMs = () => Date.now();

export default async function CalendarPage() {
  const supabase = await createClient();

  const sinceDay = dayKey(startOfMyDay(nowMs()) - 30 * DAY_MS);
  const [{ data: rows, error: listingsError }, { data: buyers }, { data: log, error: logError }, { data: fb, error: fbError }, { data: tickRows, error: tickError }] = await Promise.all([
    supabase.from("properties").select("*, property_photos(photo_type, image_url, sort_order)").eq("status", "Available").order("id", { ascending: true }),
    supabase.from("buyers").select("*").eq("purpose", "Buy"),
    supabase.from("share_log").select("id, property_id, idea_key, platform, shared_at").order("shared_at", { ascending: false }).limit(600),
    supabase.from("facebook_posts").select("listing_id, posted_at").neq("status", "removed").order("posted_at", { ascending: false }).limit(2000),
    supabase.from("calendar_ticks").select("day, item_key, status").gte("day", sinceDay).limit(2000),
  ]);

  if (listingsError) console.error("Calendar listings error:", listingsError);

  const listings: CalendarListing[] = ((rows ?? []) as Row[]).map((r) => {
    const photos = Array.isArray(r.property_photos) ? r.property_photos : [];
    const urls = orderedPhotoUrls(r.category, photos);
    const matches = (buyers ?? []).reduce((n: number, b: unknown) => n + (calculateMatchScore(b, r).score >= 60 ? 1 : 0), 0);
    return {
      id: r.id,
      title: r.title ?? null,
      category: r.category ?? null,
      purpose: r.purpose ?? null,
      price: r.price ?? null,
      status: r.status ?? null,
      is_public: r.is_public ?? null,
      area: r.area ?? null,
      city: r.city ?? null,
      state: r.state ?? null,
      property_type: r.property_type ?? null,
      property_sub_type: r.property_sub_type ?? null,
      land_type: r.land_type ?? null,
      bedrooms: r.bedrooms ?? null,
      bathrooms: r.bathrooms ?? null,
      built_up: r.built_up ?? null,
      land_size: r.land_size ?? null,
      tenure: r.tenure ?? null,
      created_at: r.created_at ?? null,
      photoCount: urls.length,
      matches,
      cover: urls[0] ? thumbUrlFor(urls[0]) ?? urls[0] : null,
    };
  });

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="label-caption mb-1">MARKETING</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-stone-900">Posting calendar</h1>
          <p className="mt-1 text-sm text-stone-600">What to post each day, planned from the Year plan. Follow the list.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/year-plan" className="min-h-11 inline-flex items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-800">See Year plan</Link>
          <Link href="/marketing" className="min-h-11 inline-flex items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-800">Back to Marketing</Link>
        </div>
      </div>

      {(logError || fbError) && (
        <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Some posting history could not be read, so the calendar may suggest a listing you already posted. Run the saved SQL files (07 and 14) if this keeps showing.
        </p>
      )}

      <PostCalendar listings={listings} shareHistory={(log ?? []) as ShareEntry[]} fbHistory={(fb ?? []) as FbEntry[]} serverNow={nowMs()} ticks={(tickRows ?? []) as CalTick[]} ticksReady={!tickError} />
    </div>
  );
}
