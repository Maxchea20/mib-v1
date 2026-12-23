export const dynamic = "force-dynamic";

import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import VideoAStudio, { type StudioListing } from "@/components/videoA/VideoAStudio";

/*
| MARKETING > VIDEO STUDIO > VIDEO A (Property Reel & Walkthrough)
| Reads the listings with the logged-in user's own access. Everything else is in the VideoAStudio component.
*/

export default async function StudioPage({ searchParams }: { searchParams: Promise<{ listing?: string }> }) {
  const { listing } = await searchParams;
  const initialId = Number.isInteger(Number(listing)) && Number(listing) > 0 ? Number(listing) : null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("properties")
    .select("*, property_photos(id, photo_type, image_url, sort_order)")
    .order("id", { ascending: false })
    .limit(300);
  if (error) console.error("Studio listings error:", error);

  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="label-caption mb-1">MARKETING · VIDEO STUDIO</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-stone-900">Video A · Property Reel &amp; Walkthrough</h1>
          <p className="mt-1 text-sm text-stone-600">A 45–60 second vertical video of a listing with you presenting it.</p>
        </div>
        <Link href="/marketing" className="min-h-11 inline-flex items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-800">Back to Marketing</Link>
      </div>
      {error && <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">The listings could not be read.</p>}
      <VideoAStudio listings={(data ?? []) as StudioListing[]} initialId={initialId} />
    </div>
  );
}
