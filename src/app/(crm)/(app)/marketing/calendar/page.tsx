export const dynamic = "force-dynamic";

import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { loadPostingData } from "@/lib/postingData";
import PostCalendar from "@/components/marketing/PostCalendar";

/*
| MARKETING > CALENDAR
| Plans what to post each day (reels and Facebook groups) from the Year plan and the posting history.
| Reads with the logged-in user's own access. Nothing is posted automatically.
*/

const nowMs = () => Date.now();

export default async function CalendarPage() {
  const supabase = await createClient();
  const now = nowMs();
  const data = await loadPostingData(supabase, now, { onlyAvailable: true });

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="label-caption mb-1">MARKETING</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-stone-900">Posting calendar</h1>
          <p className="mt-1 text-sm text-stone-600">What to post each day, planned from the Year plan. Follow the list.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/marketing/today" className="min-h-11 inline-flex items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-800">Today: captions and share</Link>
          <Link href="/marketing/history" className="min-h-11 inline-flex items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-800">Posting history</Link>
          <Link href="/year-plan" className="min-h-11 inline-flex items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-800">See Year plan</Link>
          <Link href="/marketing" className="min-h-11 inline-flex items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-800">Back to Marketing</Link>
        </div>
      </div>

      {(data.shareLogError || data.fbError) && (
        <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Some posting history could not be read, so the calendar may suggest a listing you already posted. Run the saved SQL files (07 and 14) if this keeps showing.
        </p>
      )}

      <PostCalendar listings={data.listings} shareHistory={data.shareLog} fbHistory={data.fbPosts} serverNow={now} ticks={data.ticks} ticksReady={!data.ticksError} />
    </div>
  );
}
