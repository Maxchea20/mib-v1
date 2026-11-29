"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import ThumbImg from "@/components/ThumbImg";
import { PHOTOS_CHANGED_EVENT } from "@/lib/photoSlots";
import { MIN_BOX, type Rect } from "@/lib/cleanPhoto";

/*
| Remove banner / watermark. Pick a photo, drag a box over the banner or watermark, and press the button.
| Only the box is filled in (by OpenAI, from the surrounding scene); the rest of the photo is unchanged.
| The original is kept, so "Restore original" brings it back.
*/

type Photo = { id: number; photo_type: string | null; image_url: string | null };

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

export default function WatermarkRemover({ propertyId }: { propertyId: number }) {
  const [open, setOpen] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [photoId, setPhotoId] = useState<number | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [allowed, setAllowed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0); // changes after an edit, so the preview shows the new picture
  const box = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase.from("property_photos").select("id, photo_type, image_url").eq("property_id", propertyId).order("id", { ascending: true });
    setPhotos(((data as Photo[]) ?? []).filter((p) => p.image_url));
  }, [propertyId]);

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [open, load]);

  const chosen = photos.find((p) => p.id === photoId) ?? null;

  const point = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return { x: clamp01((e.clientX - r.left) / r.width), y: clamp01((e.clientY - r.top) / r.height) };
  };
  const down = (e: React.PointerEvent) => {
    if (busy) return;
    box.current?.setPointerCapture(e.pointerId);
    start.current = point(e);
    setRect(null);
    setMessage("");
  };
  const move = (e: React.PointerEvent) => {
    if (!start.current) return;
    const p = point(e);
    const s = start.current;
    setRect({ x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) });
  };
  const up = () => {
    start.current = null;
    setRect((r) => (r && r.w >= MIN_BOX && r.h >= MIN_BOX ? r : null));
  };

  async function send(mode: "clean" | "restore") {
    if (!chosen) return setError("Choose a photo first.");
    if (mode === "clean" && !rect) return setError("Drag a box over the banner or watermark first.");
    setBusy(true);
    setError("");
    setMessage(mode === "clean" ? "Removing it. This takes about half a minute…" : "Restoring…");
    try {
      const res = await fetch("/api/photos/clean", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, propertyId, photoId: chosen.id, rect }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "It did not work.");
      setMessage(mode === "clean" ? "Done. The photo is updated. If a trace is left, drag a box again over it." : "The original is back.");
      setRect(null);
      setVersion((v) => v + 1);
      await load();
      window.dispatchEvent(new CustomEvent(PHOTOS_CHANGED_EVENT));
    } catch (e) {
      setError(e instanceof Error ? e.message : "It did not work.");
      setMessage("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-4">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="min-h-12 rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-black" data-testid="watermark-open">
        {open ? "Close" : "Remove banner / watermark"}
      </button>

      {open && (
        <div className="mt-3 rounded-lg border bg-gray-50 p-4" data-testid="watermark-panel">
          <p className="text-sm text-gray-700">
            Choose a photo, then <b>drag a box</b> over the banner or watermark. Only that box is filled in from the surrounding scene. The rest of the photo stays the same, and the original is kept.
          </p>

          <label htmlFor="wm-photo" className="mt-3 block text-sm font-semibold text-black">Photo</label>
          <select
            id="wm-photo"
            value={photoId ?? ""}
            onChange={(e) => {
              setPhotoId(e.target.value ? Number(e.target.value) : null);
              setRect(null);
              setMessage("");
              setError("");
            }}
            disabled={busy}
            className="mt-1 min-h-12 w-full rounded-lg border border-gray-300 bg-white px-3 text-base text-black"
          >
            <option value="">Choose a photo…</option>
            {photos.map((p) => (
              <option key={p.id} value={p.id}>{p.photo_type ?? `Photo ${p.id}`}</option>
            ))}
          </select>

          {chosen && (
            <div className="mt-3">
              <div
                ref={box}
                onPointerDown={down}
                onPointerMove={move}
                onPointerUp={up}
                onPointerCancel={up}
                className="relative w-full cursor-crosshair select-none overflow-hidden rounded-lg border bg-black"
                style={{ touchAction: "none" }}
                data-testid="watermark-box"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  key={`${chosen.id}-${version}`}
                  src={`${chosen.image_url!.split("?")[0]}?v=${version}-${chosen.image_url!.split("?t=")[1] ?? ""}`}
                  alt={chosen.photo_type ?? "Photo"}
                  className="pointer-events-none block h-auto w-full"
                  draggable={false}
                />
                {rect && (
                  <div
                    className="pointer-events-none absolute border-2 border-red-500 bg-red-500/20"
                    style={{ left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.w * 100}%`, height: `${rect.h * 100}%` }}
                    data-testid="watermark-rect"
                  />
                )}
              </div>
              <p className="mt-1 text-xs text-gray-600">{rect ? "Box set. Drag again to change it." : "Press and drag on the photo to draw the box."}</p>
            </div>
          )}

          <label className="mt-3 flex min-h-12 cursor-pointer items-center gap-3 text-sm text-black">
            <input type="checkbox" checked={allowed} onChange={(e) => setAllowed(e.target.checked)} className="h-5 w-5" />
            I own this photo or have permission to edit it.
          </label>

          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => send("clean")} disabled={busy || !chosen || !rect || !allowed} className="min-h-12 rounded-lg bg-black px-5 text-sm font-semibold text-white disabled:opacity-40" data-testid="watermark-go">
              {busy ? "Working…" : "Remove it"}
            </button>
            <button type="button" onClick={() => send("restore")} disabled={busy || !chosen} className="min-h-12 rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-black disabled:opacity-40">
              Restore original
            </button>
          </div>

          {error && <p role="alert" className="mt-3 text-sm font-semibold text-red-700">{error}</p>}
          {message && !error && <p role="status" className="mt-3 text-sm font-semibold text-emerald-700">{message}</p>}
          <p className="mt-2 text-xs text-gray-500">Each removal uses a little OpenAI credit.</p>
        </div>
      )}
    </div>
  );
}
