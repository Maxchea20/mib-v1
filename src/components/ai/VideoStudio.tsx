"use client";

import { useState } from "react";
import Link from "next/link";
import HookPosterTab from "@/components/ai/HookPosterTab";
import DirectorSheetTab from "@/components/ai/DirectorSheetTab";

/*
| VIDEO STUDIO. The script and scenes for a video with you in it. A listing's hook poster lives in the listing's Design tab;
| a topic video (no listing, like Zoning 101) makes its hook poster here, as step 1.
| Pick a listing, or pick "A topic" for a video that is not about one property (Zoning 101).
*/

type Photo = { id: number; photo_type: string | null; image_url: string | null };
export type StudioListing = { id: number; title?: string | null; headline?: string | null; area?: string | null; city?: string | null; price?: number | string | null; status?: string | null; property_photos?: Photo[] } & Record<string, unknown>;

const field = "min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 text-sm text-stone-900";
const tabBtn = (on: boolean) => `min-h-11 flex-1 rounded-lg px-3 text-sm font-bold ${on ? "bg-[var(--copper)] text-white" : "bg-white text-stone-800 border border-stone-300"}`;

const label = (l: StudioListing) => [l.title || l.headline || `Listing ${l.id}`, [l.area, l.city].filter(Boolean).join(", ")].filter(Boolean).join(" · ");

export default function VideoStudio({ listings, initialId = null, locked = false }: { listings: StudioListing[]; initialId?: number | null; locked?: boolean }) {
  const [id, setId] = useState<number | null>(initialId && listings.some((l) => l.id === initialId) ? initialId : null);
  const [search, setSearch] = useState("");
  const [step, setStep] = useState<"hook" | "director">("director");

  const listing = listings.find((l) => l.id === id) ?? null;
  const q = search.trim().toLowerCase();
  const shown = (q ? listings.filter((l) => `${label(l)} ${l.price ?? ""}`.toLowerCase().includes(q)) : listings).slice(0, 40);

  return (
    <div className="space-y-4">
      {!locked && (
        <div className="rounded-xl border bg-white p-4 shadow-sm sm:p-5">
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-stone-500">What is the video about?</p>
          <div className="mb-3 flex gap-2">
            <button type="button" className={tabBtn(id === null)} onClick={() => setId(null)}>A topic (not one property)</button>
            <button type="button" className={tabBtn(id !== null)} onClick={() => { if (id === null && listings[0]) setId(listings[0].id); }}>A listing</button>
          </div>
          {id !== null && (
            <>
              <input className={`${field} mb-2`} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by title, taman or price" />
              <div className="max-h-64 space-y-1.5 overflow-y-auto">
                {shown.map((l) => (
                  <button key={l.id} type="button" onClick={() => setId(l.id)} className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-sm ${l.id === id ? "border-[var(--copper)] bg-[#fffaf3]" : "border-stone-200 bg-stone-50"}`}>
                    <span className="min-w-0 truncate font-semibold text-stone-900">{label(l)}</span>
                    <span className="flex-none text-xs text-stone-500">{l.price ? `RM ${Number(String(l.price).replace(/[^\d.]/g, "")).toLocaleString("en-MY")}` : ""}{l.status ? ` · ${l.status}` : ""}</span>
                  </button>
                ))}
                {shown.length === 0 && <p className="text-sm text-stone-600">No listing matches.</p>}
              </div>
            </>
          )}
          {listing && <p className="mt-2 text-xs text-stone-500">Using: <b>{label(listing)}</b></p>}
        </div>
      )}

      {listing ? (
        <>
          <p className="rounded-lg border border-stone-200 bg-white p-3 text-sm text-stone-700">
            The hook poster for a listing is made in that listing&apos;s <b>Design</b> tab.{" "}
            <Link href={`/listings/${listing.id}?tab=ai`} className="font-semibold underline">Open Design</Link>
          </p>
          <DirectorSheetTab key={`dir-${id}`} listing={listing} />
        </>
      ) : (
        <>
          <div className="flex gap-2">
            <button type="button" className={tabBtn(step === "hook")} onClick={() => setStep("hook")}>1 · Hook poster</button>
            <button type="button" className={tabBtn(step === "director")} onClick={() => setStep("director")}>2 · Script and scenes</button>
          </div>
          {step === "hook" ? <HookPosterTab key="hook-topic" listing={null} /> : <DirectorSheetTab key="dir-topic" listing={null} />}
        </>
      )}
    </div>
  );
}
