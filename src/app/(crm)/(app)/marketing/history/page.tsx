export const dynamic = "force-dynamic";

import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { buildHistory, myDay } from "@/lib/postHistory";
import { orderedPhotoUrls } from "@/lib/shareKit";
import { thumbUrlFor } from "@/lib/photoSize";
import PostHistory from "@/components/marketing/PostHistory";

/*
| MARKETING > POSTING HISTORY
| A calendar of what was actually posted, and where, for every listing.
| Reads share_log, facebook_posts and calendar_ticks with the logged-in user's own access. Writes nothing.
*/

const nowMs = () => Date.now();

export default async function HistoryPage() {
  const supabase = await createClient();
  const [props, shares, groupPosts, ticks, groups] = await Promise.all([
    supabase.from("properties").select("id, title, area, city, category, status, property_photos(photo_type, image_url, sort_order)").order("id", { ascending: true }).limit(2000),
    supabase.from("share_log").select("property_id, idea_key, platform, shared_at").order("shared_at", { ascending: false }).limit(5000),
    supabase.from("facebook_posts").select("listing_id, group_url, post_url, status, posted_at").order("posted_at", { ascending: false }).limit(8000),
    supabase.from("calendar_ticks").select("day, item_key, status").order("day", { ascending: false }).limit(5000),
    supabase.from("facebook_groups").select("name, group_url").limit(2000),
  ]);

  const groupNames = new Map<string, string>();
  for (const g of groups.data ?? []) if (g.group_url && g.name) groupNames.set(g.group_url, g.name);

  const entries = buildHistory({
    shares: shares.data ?? [],
    groupPosts: groupPosts.data ?? [],
    ticks: ticks.data ?? [],
    groupNames,
  });
  const titles: Record<number, string> = {};
  const covers: Record<number, string> = {};
  for (const p of props.data ?? []) {
    titles[p.id] = p.title || `Listing #${p.id}`;
    const urls = orderedPhotoUrls(p.category, Array.isArray(p.property_photos) ? p.property_photos : []);
    if (urls[0]) covers[p.id] = thumbUrlFor(urls[0]) ?? urls[0];
  }
  const failed = [shares.error, groupPosts.error, ticks.error].filter(Boolean).length;

  return (
    <div className="mx-auto max-w-7xl p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="label-caption mb-1">MARKETING</p>
          <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl">Posting history</h1>
          <p className="mt-1 text-sm text-stone-600">What was posted, where, and when. Which listings you posted lately, and when.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/marketing/calendar" className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-800">Posting calendar</Link>
          <Link href="/marketing/today" className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-800">Today</Link>
        </div>
      </div>
      {failed > 0 && (
        <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Part of the posting record could not be read, so the history may be incomplete. Run the saved SQL files (07, 14 and 17) if this keeps showing.
        </p>
      )}
      <PostHistory entries={entries} titles={titles} covers={covers} today={myDay(nowMs())} />
    </div>
  );
}
