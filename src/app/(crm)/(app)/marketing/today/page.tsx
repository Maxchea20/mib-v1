export const dynamic = "force-dynamic";

import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { loadPostingData } from "@/lib/postingData";
import { buildCalendar } from "@/lib/postCalendar";
import TodayBoard from "@/components/marketing/TodayBoard";
import type { ShareEntry } from "@/lib/todayPlan";

/*
| MARKETING > TODAY
| Captions and share for today's post. The listing and tip it opens on come from the Posting calendar,
| so the two pages never disagree. Reads with the logged-in user's own access. Nothing is posted automatically.
*/

/** Kept outside the page so the page itself stays pure. */
const nowMs = () => Date.now();

type Props = { searchParams: Promise<{ listing?: string }> };

export default async function TodayPage({ searchParams }: Props) {
  const { listing: listingParam } = await searchParams;
  const asked = Number(listingParam);
  const supabase = await createClient();
  const now = nowMs();
  const data = await loadPostingData(supabase, now);

  // Reels ticked on the Posting calendar count as shared here too (no platform is recorded for them).
  const calendarShares: ShareEntry[] = data.ticks.flatMap((t) => {
    const id = Number(t.item_key.slice(5));
    return t.item_key.startsWith("reel:") && Number.isInteger(id) ? [{ property_id: id, idea_key: null, platform: "calendar", shared_at: `${t.day}T12:00:00+08:00` }] : [];
  });
  const history = [...data.shareLog, ...calendarShares];

  // What the calendar plans for today.
  const today = buildCalendar({ listings: data.listings, shareHistory: history, fbHistory: data.fbPosts, now, days: 1, ticks: data.ticks })[0];
  const plannedId = today?.reel?.listing.id ?? null;
  const plannedIdeaKey = today?.idea?.idea.key ?? null;
  const initialId = Number.isInteger(asked) && data.listings.some((l) => l.id === asked) ? asked : null;

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="label-caption mb-1">MARKETING</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-stone-900">Today</h1>
        </div>
        <div className="flex flex-wrap gap-2">
        <Link href="/marketing/calendar" className="min-h-11 inline-flex items-center rounded-lg bg-stone-900 px-4 text-sm font-semibold text-white">
          📅 Posting calendar
        </Link>
        <Link href="/year-plan" className="min-h-11 inline-flex items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-800">
          See Year plan
        </Link>
        <Link href="/marketing" className="min-h-11 inline-flex items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-800">
          Back to Marketing
        </Link>
        </div>
      </div>

      <TodayBoard listings={data.listings} history={history} historyReady={!data.shareLogError} serverNow={now} plannedId={plannedId} plannedIdeaKey={plannedIdeaKey} initialId={initialId} />
    </div>
  );
}
