"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { thumbUrlFor } from "@/lib/photoSize";
import { PHOTOS_CHANGED_EVENT } from "@/lib/photoSlots";
import { SHAPES, type Shape } from "@/lib/enhancePhoto";

/*
| Enhance photos: brightness, colour balance, sharpness and 4:3, for one photo or all of them.
| No AI and no cost. The photo as it was is kept, so "Undo" brings it back.
*/

type Photo = { id: number; photo_type: string | null; image_url: string | null };

export default function PhotoEnhancer({ propertyId }: { propertyId: number }) {
  const [open, setOpen] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [enhanced, setEnhanced] = useState<number[]>([]);
  const [picked, setPicked] = useState<number[]>([]);
  const [shape, setShape] = useState<Shape>("auto");
  const [preview, setPreview] = useState<{ name: string; before: string; after: string } | null>(null);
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
  const undoable = chosen.filter((p) => enhanced.includes(p.id));

  async function showPreview() {
    const p = chosen[0];
    if (!p) return;
    setError("");
    setMessage("");
    setPreview(null);
    setBusy("Making a preview…");
    try {
      const d = await call({ mode: "preview", photoId: p.id, shape });
      setPreview({ name: nameOf(p), before: d.before, after: d.after });
    } catch (e) {
      setError(e instanceof Error ? e.message : "It did not work.");
    } finally {
      setBusy("");
    }
  }

  async function run(mode: "enhance" | "restore", list: Photo[]) {
    setError("");
    setMessage("");
    setPreview(null);
    const failed: string[] = [];
    let ok = 0;
    for (const [i, p] of list.entries()) {
      setBusy(`${mode === "enhance" ? "Enhancing" : "Undoing"} ${i + 1} of ${list.length}…`);
      try {
        await call({ mode, photoId: p.id, shape });
        ok++;
      } catch (e) {
        failed.push(`${nameOf(p)} (${e instanceof Error ? e.message : "did not work"})`);
      }
    }
    setBusy("");
    if (ok) setMessage(`${ok} photo${ok === 1 ? "" : "s"} ${mode === "enhance" ? "enhanced. Not happy? Tick it and press Undo." : "put back as before."}`);
    if (failed.length) setError(`Not done: ${failed.join(", ")}`);
    setPicked([]);
    // the listeners reload this panel and every photo card
    window.dispatchEvent(new CustomEvent(PHOTOS_CHANGED_EVENT));
  }

  const btn = "min-h-12 rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-black disabled:opacity-40";

  return (
    <div className="mb-4">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className={btn} data-testid="enhance-open">
        {open ? "Close" : "✨ Enhance photos (light, colour, 4:3)"}
      </button>

      {open && (
        <div className="mt-3 rounded-lg border bg-gray-50 p-4" data-testid="enhance-panel">
          <p className="text-sm text-gray-700">
            Tick the photos, then press <b>Enhance</b>. It fixes dark photos, balances the colour, sharpens, and makes them 4:3. Nothing in the picture is added or removed, and you can undo it.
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
                        alt={nameOf(p)}
                        className="aspect-[4/3] w-full object-contain"
                      />
                      <span className="block truncate px-1 py-1 text-xs text-black">{nameOf(p)}</span>
                      {enhanced.includes(p.id) && <span className="absolute right-1 top-1 rounded bg-emerald-700 px-1.5 py-0.5 text-[11px] font-semibold text-white">Enhanced</span>}
                    </label>
                  );
                })}
              </div>

              <label htmlFor="enh-shape" className="mt-3 block text-sm font-semibold text-black">Shape</label>
              <select
                id="enh-shape"
                value={shape}
                disabled={Boolean(busy)}
                onChange={(e) => {
                  setShape(e.target.value as Shape);
                  setPreview(null);
                }}
                className="mt-1 min-h-12 w-full rounded-lg border border-gray-300 bg-white px-3 text-base text-black sm:w-auto"
              >
                {SHAPES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>

              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => run("enhance", chosen)} disabled={Boolean(busy) || chosen.length === 0} className="min-h-12 rounded-lg bg-black px-5 text-sm font-semibold text-white disabled:opacity-40" data-testid="enhance-go">
                  {busy || (chosen.length ? `Enhance ${chosen.length} photo${chosen.length === 1 ? "" : "s"}` : "Enhance")}
                </button>
                <button type="button" onClick={showPreview} disabled={Boolean(busy) || chosen.length === 0} className={btn}>Preview first</button>
                <button type="button" onClick={() => run("restore", undoable)} disabled={Boolean(busy) || undoable.length === 0} className={btn}>Undo</button>
              </div>
            </>
          )}

          {preview && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2" data-testid="enhance-preview">
              {([["Before", preview.before], ["After", preview.after]] as const).map(([label, src]) => (
                <figure key={label}>
                  <figcaption className="mb-1 text-xs font-semibold text-black">{label}: {preview.name}</figcaption>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt={`${label}: ${preview.name}`} className="w-full rounded-lg border" />
                </figure>
              ))}
            </div>
          )}

          {error && <p role="alert" className="mt-3 text-sm font-semibold text-red-700">{error}</p>}
          {message && <p role="status" className="mt-3 text-sm font-semibold text-emerald-700">{message}</p>}
          <p className="mt-2 text-xs text-gray-500">Free: no AI credit is used. A very small photo gets clearer, but cannot become a sharp big one.</p>
        </div>
      )}
    </div>
  );
}
