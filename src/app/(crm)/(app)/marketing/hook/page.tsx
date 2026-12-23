import Link from "next/link";
import HookPosterTab from "@/components/ai/HookPosterTab";

/*
| MARKETING > HOOK POSTER (topics)
| A poster for a topic video, such as Zoning 101 or Freehold vs Leasehold. For a real listing use the Hook tab on the listing.
*/

export default function HookPosterPage() {
  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="label-caption mb-1">MARKETING</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-stone-900">Hook poster</h1>
          <p className="mt-1 text-sm text-stone-600">The first 2 seconds of a video: one big idea, you pointing at it, one action line.</p>
        </div>
        <Link href="/marketing" className="min-h-11 inline-flex items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-800">Back to Marketing</Link>
      </div>
      <HookPosterTab listing={null} />
    </div>
  );
}
