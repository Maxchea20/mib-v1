import Link from "next/link";
import DirectorSheetTab from "@/components/ai/DirectorSheetTab";

/*
| MARKETING > DIRECTOR SHEET (topics)
| A script and scene plan for a topic video, such as Zoning 101. For a real listing use the Director tab on the listing.
*/

export default function DirectorPage() {
  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="label-caption mb-1">MARKETING</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-stone-900">Director sheet</h1>
          <p className="mt-1 text-sm text-stone-600">Script and scene-by-scene directions for a video with you in it.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/marketing/hook" className="min-h-11 inline-flex items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-800">Hook poster</Link>
          <Link href="/marketing" className="min-h-11 inline-flex items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-800">Back to Marketing</Link>
        </div>
      </div>
      <DirectorSheetTab listing={null} />
    </div>
  );
}
