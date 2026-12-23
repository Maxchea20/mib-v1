import Link from "next/link";

/*
| MARKETING > VIDEO STUDIO > VIDEO A (Property Reel & Walkthrough)
| Being rebuilt from the Video A master instruction, in stages. Nothing on this page generates a video yet.
*/

export default function StudioPage() {
  return (
    <div className="max-w-3xl mx-auto p-4 sm:p-6">
      <p className="label-caption mb-1">MARKETING</p>
      <h1 className="text-2xl sm:text-3xl font-bold text-stone-900">Video Studio · Video A</h1>
      <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
        Video A (Property Reel &amp; Walkthrough) is being rebuilt in stages. This page does not make videos yet.
      </div>
      <Link href="/marketing" className="mt-4 min-h-11 inline-flex items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-800">Back to Marketing</Link>
    </div>
  );
}
