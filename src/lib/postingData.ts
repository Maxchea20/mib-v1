import { calculateMatchScore } from "./matching";
import { orderedPhotoUrls, type ShareListing, type SharePhoto } from "./shareKit";
import { thumbUrlFor } from "./photoSize";
import { dayKey, type CalListing, type CalTick, type FbEntry } from "./postCalendar";
import { DAY_MS, startOfMyDay, type ShareEntry } from "./todayPlan";
import { myMonth, seasonFit } from "./yearPlan";
import type { createClient } from "./supabase/server";

/*
| One place that loads what the Today page and the Posting calendar both need:
| the listings (with cover, photo count, buyer matches and season), the share log, the Facebook
| post records and the calendar ticks. Both pages used to carry their own copy of this.
| Reads with the logged-in user's own access.
*/

type Row = ShareListing & { id: number; property_photos?: SharePhoto[] | null; created_at?: string | null };
type Supa = Awaited<ReturnType<typeof createClient>>;

export type PostingListing = CalListing & { cover: string | null };

export type PostingData = {
  listings: PostingListing[];
  shareLog: ShareEntry[];
  fbPosts: FbEntry[];
  ticks: CalTick[];
  shareLogError: boolean;
  fbError: boolean;
  ticksError: boolean;
};

export async function loadPostingData(supabase: Supa, now: number, opts: { onlyAvailable?: boolean } = {}): Promise<PostingData> {
  const sinceDay = dayKey(startOfMyDay(now) - 30 * DAY_MS);
  let listingsQuery = supabase.from("properties").select("*, property_photos(photo_type, image_url, sort_order)").order("id", { ascending: true });
  if (opts.onlyAvailable) listingsQuery = listingsQuery.eq("status", "Available");

  const [{ data: rows, error: listingsError }, { data: buyers }, { data: log, error: logError }, { data: fb, error: fbError }, { data: ticks, error: ticksError }] = await Promise.all([
    listingsQuery,
    supabase.from("buyers").select("*").eq("purpose", "Buy"),
    supabase.from("share_log").select("id, property_id, idea_key, platform, shared_at").order("shared_at", { ascending: false }).limit(600),
    supabase.from("facebook_posts").select("listing_id, posted_at").neq("status", "removed").order("posted_at", { ascending: false }).limit(2000),
    supabase.from("calendar_ticks").select("day, item_key, status").gte("day", sinceDay).limit(2000),
  ]);
  if (listingsError) console.error("Posting data listings error:", listingsError);

  const month = myMonth(now);
  const listings: PostingListing[] = ((rows ?? []) as Row[]).map((r) => {
    const photos = Array.isArray(r.property_photos) ? r.property_photos : [];
    const urls = orderedPhotoUrls(r.category, photos);
    const matches = (buyers ?? []).reduce((n: number, b: unknown) => n + (calculateMatchScore(b, r).score >= 60 ? 1 : 0), 0);
    const fit = seasonFit(r, month);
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
      seasonScore: fit.score,
      seasonCategory: fit.category,
      cover: urls[0] ? thumbUrlFor(urls[0]) ?? urls[0] : null,
    };
  });

  return {
    listings,
    shareLog: (log ?? []) as ShareEntry[],
    fbPosts: (fb ?? []) as FbEntry[],
    ticks: (ticks ?? []) as CalTick[],
    shareLogError: !!logError,
    fbError: !!fbError,
    ticksError: !!ticksError,
  };
}
