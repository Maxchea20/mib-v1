"use client";

import { useState } from "react";
import { HOOK_STYLES, suggestFromListing, type HookStyle } from "@/lib/hookPoster";

/*
| HOOK POSTER. The first 2 seconds of a TikTok / Reel: one big idea, you pointing at it, one action line.
| The AI designs each poster fresh (no fixed template). The words are given exactly and checked afterwards.
| For a listing it can use the listing's real photos; for a topic (like Zoning 101) it makes its own background.
*/

type Photo = { id: number; photo_type: string | null; image_url: string | null };
type Check = { checked: boolean; missing: string[] };

const field = "min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 text-sm text-stone-900";
const chip = (on: boolean) => `min-h-10 rounded-full border px-4 text-sm font-semibold ${on ? "border-transparent bg-[var(--copper)] text-white" : "border-stone-300 bg-white text-stone-800"}`;

type ListingLike = { id?: number; property_photos?: Photo[] } & Record<string, unknown>;

export default function HookPosterTab({ listing }: { listing?: ListingLike | null }) {
  const photos: Photo[] = (listing?.property_photos ?? []).filter((p: Photo) => !!p.image_url);
  const [style, setStyle] = useState<HookStyle>(listing ? "price" : "explainer");
  const first = listing ? suggestFromListing(listing, "price") : { headline: "", kicker: "", points: [] as string[] };
  const [headline, setHeadline] = useState(first.headline);
  const [kicker, setKicker] = useState(first.kicker);
  const [points, setPoints] = useState<string[]>([...first.points, "", "", ""].slice(0, 3));
  const [edited, setEdited] = useState(false);
  const [chosen, setChosen] = useState<string[]>(photos[0]?.image_url ? [photos[0].image_url] : []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [image, setImage] = useState("");
  const [check, setCheck] = useState<Check | null>(null);
  const [zones, setZones] = useState(false);

  function pickStyle(next: HookStyle) {
    setStyle(next);
    if (listing && !edited) {
      const s = suggestFromListing(listing, next);
      setHeadline(s.headline);
      setKicker(s.kicker);
      setPoints([...s.points, "", "", ""].slice(0, 3));
    }
  }

  function togglePhoto(url: string) {
    setChosen((cur) => (cur.includes(url) ? cur.filter((u) => u !== url) : [...cur, url].slice(-3)));
  }

  async function make() {
    if (busy) return;
    setBusy(true);
    setError("");
    setCheck(null);
    try {
      const res = await fetch("/api/ai/hook-poster", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          style,
          headline,
          kicker,
          points: points.filter((p) => p.trim()),
          listingId: listing?.id ?? null,
          photoUrls: chosen,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Could not make the poster.");
      setImage(data.image);
      setCheck(data.textCheck ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not make the poster.");
    }
    setBusy(false);
  }

  const edit = (fn: () => void) => { setEdited(true); fn(); };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
      <div className="space-y-4">
        <div className="rounded-xl border bg-white p-4 shadow-sm sm:p-5">
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-stone-500">1 · Kind of hook</p>
          <div className="flex flex-wrap gap-2">
            {HOOK_STYLES.map((s) => <button key={s.id} type="button" className={chip(style === s.id)} onClick={() => pickStyle(s.id)}>{s.label}</button>)}
          </div>
          <p className="mt-2 text-xs text-stone-500">{HOOK_STYLES.find((s) => s.id === style)?.hint}</p>
        </div>

        <div className="rounded-xl border bg-white p-4 shadow-sm sm:p-5">
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-stone-500">2 · The words (shown exactly as typed)</p>
          <label className="text-xs font-semibold text-stone-600">Headline</label>
          <input className={`${field} mb-2`} value={headline} maxLength={60} onChange={(e) => edit(() => setHeadline(e.target.value))} placeholder="For example RM1.8M, or FREEHOLD VS LEASEHOLD" />
          <label className="text-xs font-semibold text-stone-600">Small line above (optional)</label>
          <input className={`${field} mb-2`} value={kicker} maxLength={40} onChange={(e) => edit(() => setKicker(e.target.value))} placeholder="For example TAMAN GOLF, IPOH" />
          <label className="text-xs font-semibold text-stone-600">Up to 3 short points</label>
          {points.map((p, i) => (
            <input key={i} className={`${field} mb-2`} value={p} maxLength={40} onChange={(e) => edit(() => setPoints((cur) => cur.map((v, j) => (j === i ? e.target.value : v))))} placeholder={`Point ${i + 1}`} />
          ))}
          <p className="text-xs text-stone-500">Your action line and number are added for you: ASK MAX and 016-5210993.</p>
        </div>

        {listing ? (
          <div className="rounded-xl border bg-white p-4 shadow-sm sm:p-5">
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-stone-500">3 · Property photos to use (up to 3)</p>
            {photos.length === 0 ? <p className="text-sm text-stone-600">This listing has no photos yet, so the AI will design a background.</p> : (
              <div className="flex flex-wrap gap-2">
                {photos.slice(0, 12).map((p) => {
                  const on = chosen.includes(p.image_url!);
                  return (
                    <button key={p.id} type="button" onClick={() => togglePhoto(p.image_url!)} className={`overflow-hidden rounded-lg border-4 ${on ? "border-[var(--copper)]" : "border-transparent"}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.image_url!} alt={p.photo_type ?? "Photo"} className="h-16 w-24 object-cover" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-xl border bg-white p-4 text-sm text-stone-700 shadow-sm sm:p-5">
            <p className="mb-1 text-xs font-bold uppercase tracking-wider text-stone-500">3 · Background</p>
            Topic posters get a generic background made by the AI. To make a poster for a real listing, open the listing and use its Hook tab.
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={busy || !headline.trim()} onClick={() => void make()} className="min-h-12 rounded-lg bg-[var(--copper)] px-6 text-sm font-bold text-white disabled:opacity-50">
            {busy ? "Designing… about a minute" : image ? "Make another" : "Make the poster"}
          </button>
          {error && <p className="text-sm text-red-700">{error}</p>}
        </div>
      </div>

      <div className="rounded-xl border bg-white p-4 shadow-sm">
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-stone-500">Preview · 9:16</p>
        {image ? (
          <>
            <div className="relative mx-auto w-full max-w-[300px] overflow-hidden rounded-2xl border-4 border-stone-900 bg-black">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image} alt="Hook poster" className="block w-full" />
              {zones && <div className="absolute inset-x-0 bottom-0 flex h-[22%] items-end justify-center bg-red-600/30 pb-1 text-[10px] font-bold text-white">APP CAPTION ZONE</div>}
            </div>
            <label className="mt-2 flex items-center gap-2 text-xs text-stone-600"><input type="checkbox" checked={zones} onChange={(e) => setZones(e.target.checked)} /> Show where the apps cover the poster</label>
            <a href={image} download target="_blank" rel="noreferrer" className="mt-3 flex min-h-11 items-center justify-center rounded-lg bg-[var(--copper)] px-4 text-sm font-bold text-white">Download poster</a>
            {check && (
              <div className={`mt-3 rounded-lg border p-3 text-sm ${check.checked && check.missing.length === 0 ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-amber-300 bg-amber-50 text-amber-900"}`}>
                {!check.checked && "Could not check the words. Read the poster yourself before posting."}
                {check.checked && check.missing.length === 0 && "Word check: every word and number was found."}
                {check.checked && check.missing.length > 0 && <>These may be spelled or shown wrongly: <b>{check.missing.join(", ")}</b>. Press Make another, or fix it before posting.</>}
              </div>
            )}
            <p className="mt-2 text-xs text-stone-500">AI can slip on spelling. Always read the price and phone number before you post.</p>
          </>
        ) : (
          <div className="grid aspect-[9/16] max-w-[300px] place-items-center rounded-2xl border-2 border-dashed border-stone-300 p-6 text-center text-sm text-stone-500">
            Your poster appears here.
          </div>
        )}
      </div>
    </div>
  );
}
