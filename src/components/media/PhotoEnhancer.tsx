"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { thumbUrlFor } from "@/lib/photoSize";
import { PHOTOS_CHANGED_EVENT } from "@/lib/photoSlots";
import { AT_ONCE, fewAtATime } from "@/lib/enhancePhoto";

/*
| Enhance photos with AI: full 4:3 (the missing parts are drawn in), colour balance and quality, for one photo or all.
| Each photo uses OpenAI credit. The photo as it was is kept, so "Undo" brings it back.
*/

type Photo = { id: number; photo_type: string | null; image_url: string | null };

export default function PhotoEnhancer({ propertyId }: { propertyId: number }) {
  const [open, setOpen] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [enhanced, setEnhanced] = useState<number[]>([]);
  const [tall, setTall] = useState<number[]>([]); // much of a tall photo's 4:3 has to be made up at the sides
  const [picked, setPicked] = useState<number[]>([]);
  const [results, setResults] = useState<{ id: number; name: string; before: string; after: string }[]>([]);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const call = useCallback(
    async (body: Record<string, unknown>) => {
      const res = await fetch("/api/photos/enhance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ propertyId, ...body }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "It did not work.");
      return data;
    },
    [propertyId],
  );

  const load = useCallback(async () => {
    const { data } = await supabase.from("property_photos").select("id, photo_type, image_url").eq("property_id", propertyId).order("id", { ascending: true });
    const list = ((data as Photo[]) ?? []).filter((p) => p.image_url);
    setPhotos(list);
    setPicked((cur) => cur.filter((id) => list.some((p) => p.id === id)));
    const s = await call({ mode: "status" }).catch(() => ({ enhanced: [] }));
    setEnhanced(s.enhanced ?? []);
  }, [propertyId, call]);

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    // a photo was uploaded, moved or cleaned elsewhere on the page
    window.addEventListener(PHOTOS_CHANGED_EVENT, load);
    return () => window.removeEventListener(PHOTOS_CHANGED_EVENT, load);
  }, [open, load]);

  const nameOf = (p: Photo) => p.photo_type ?? `Photo ${p.id}`;
  const chosen = photos.filter((p) => picked.includes(p.id));
  const tallOnes = chosen.filter((p) => tall.includes(p.id));
  const undoable = chosen.filter((p) => enhanced.includes(p.id));

  async function run(mode: "enhance" | "restore", list: Photo[]) {
    setError("");
    setMessage("");
    setResults([]);
    const failed: string[] = [];
    let ok = 0;
    const show = () => setBusy(`${mode === "enhance" ? "AI is working" : "Undoing"}: ${ok + failed.length} of ${list.length} done…`);
    show();
    await fewAtATime(list, AT_ONCE, async (p) => {
      try {
        const d = await call({ mode, photoId: p.id });
        ok++;
        if (mode === "enhance") setResults((cur) => [...cur, { id: p.id, name: nameOf(p), before: d.before, after: d.url }]);
      } catch (e) {
        failed.push(`${nameOf(p)} (${e instanceof Error ? e.message : "did not work"})`);
      }
      show();
    });
    setBusy("");
    if (ok) setMessage(`${ok} photo${ok === 1 ? "" : "s"} ${mode === "enhance" ? "enhanced by AI. Check each one below. Not happy? Tick it and press Undo." : "put back as before."}`);
    if (failed.length) setError(`Not done: ${failed.join(", ")}`);
    setPicked([]);
    // the listeners reload this panel and every photo card
    window.dispatchEvent(new CustomEvent(PHOTOS_CHANGED_EVENT));
  }

  const btn = "min-h-12 rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-black disabled:opacity-40";

  return (
    <div className="mb-4">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className={btn} data-testid="enhance-open">
        {open ? "Close" : "✨ AI enhance photos (full 4:3)"}
      </button>

      {open && (
        <div className="mt-3 rounded-lg border bg-gray-50 p-4" data-testid="enhance-panel">
          <p className="text-sm text-gray-700">
            Tick the photos, then press <b>Enhance</b>. AI makes each photo a full 4:3 by drawing the missing floor, ceiling or sky, balances the colour and makes it clearer. You can undo it.
          </p>

          {photos.length === 0 ? (
            <p className="mt-3 text-sm text-gray-600">No photos yet.</p>
          ) : (
            <>
              <button type="button" disabled={Boolean(busy)} onClick={() => setPicked(picked.length === photos.length ? [] : photos.map((p) => p.id))} className={`mt-3 ${btn}`}>
                {picked.length === photos.length ? "Untick all" : `Tick all ${photos.length}`}
              </button>
              <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                {photos.map((p) => {
                  const on = picked.includes(p.id);
                  return (
                    <label key={p.id} className={`relative block cursor-pointer overflow-hidden rounded-lg border-2 bg-white ${on ? "border-black" : "border-gray-200"}`}>
                      <input
                        type="checkbox"
                        checked={on}
                        disabled={Boolean(busy)}
                        onChange={() => setPicked((cur) => (on ? cur.filter((id) => id !== p.id) : [...cur, p.id]))}
                        className="absolute left-2 top-2 h-5 w-5"
                      />
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={thumbUrlFor(p.image_url) ?? p.image_url!}
                        onError={(e) => {
                          if (e.currentTarget.src !== p.image_url) e.currentTarget.src = p.image_url!;
                        }}
                        onLoad={(e) => {
                          const isTall = e.currentTarget.naturalWidth < e.currentTarget.naturalHeight;
                          setTall((cur) => (cur.includes(p.id) === isTall ? cur : isTall ? [...cur, p.id] : cur.filter((id) => id !== p.id)));
                        }}
                        alt={nameOf(p)}
                        className="aspect-[4/3] w-full object-contain"
                      />
                      <span className="block truncate px-1 py-1 text-xs text-black">{nameOf(p)}</span>
                      {enhanced.includes(p.id) && <span className="absolute right-1 top-1 rounded bg-emerald-700 px-1.5 py-0.5 text-[11px] font-semibold text-white">Enhanced</span>}
                    </label>
                  );
                })}
              </div>

              {tallOnes.length > 0 && (
                <p className="mt-3 text-sm font-semibold text-amber-800" data-testid="enhance-tall">
                  Tall photo: {tallOnes.map(nameOf).join(", ")}. AI has to make up both sides, such as the house next door. Use a wide photo if you have one.
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => run("enhance", chosen)} disabled={Boolean(busy) || chosen.length === 0} className="min-h-12 rounded-lg bg-black px-5 text-sm font-semibold text-white disabled:opacity-40" data-testid="enhance-go">
                  {busy || (chosen.length ? `Enhance ${chosen.length} photo${chosen.length === 1 ? "" : "s"}` : "Enhance")}
                </button>
                <button type="button" onClick={() => run("restore", undoable)} disabled={Boolean(busy) || undoable.length === 0} className={btn}>Undo</button>
              </div>
            </>
          )}

          {error && <p role="alert" className="mt-3 text-sm font-semibold text-red-700">{error}</p>}
          {message && <p role="status" className="mt-3 text-sm font-semibold text-emerald-700">{message}</p>}
          {results.length > 0 && (
            <div className="mt-3 grid gap-4" data-testid="enhance-results">
              {results.map((r) => (
                <div key={r.id} className="grid grid-cols-2 items-start gap-2">
                  {([["Before", r.before], ["After", r.after]] as const).map(([label, src]) => (
                    <figure key={label}>
                      <figcaption className="mb-1 text-xs font-semibold text-black">{label}: {r.name}</figcaption>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={src} alt={`${label}: ${r.name}`} className="w-full rounded-lg border" />
                    </figure>
                  ))}
                </div>
              ))}
            </div>
          )}
          <p className="mt-2 text-xs text-gray-500">
            Uses OpenAI credit for each photo. About 1 minute for every 3 photos: keep this page open. AI can get small details wrong, so check each photo still shows the real property.
          </p>
        </div>
      )}
    </div>
  );
}
