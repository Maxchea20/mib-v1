"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import ThumbImg from "@/components/ThumbImg";
import { filesFor, importedPhotos, type PhotoRow } from "@/lib/importedPhotos";
import { photoFileName, savePhoto } from "@/lib/savePhoto";
import { PHOTOS_CHANGED_EVENT, checkMoves, movePlan } from "@/lib/photoSlots";
import { BUCKET } from "@/lib/photoSize";

/*
| Photos imported from a co-broke agent's post ("Photo 1", "Photo 2"...). They have no room name, so
| they are shown here instead of in the fixed slots. Each can be saved to the phone or deleted.
*/

/** Kept outside the component so the time is read when the button is pressed. */
const nowMs = () => Date.now();

export default function ImportedPhotos({ propertyId, slots }: { propertyId: number; slots: string[] }) {
  const [rows, setRows] = useState<PhotoRow[]>([]);
  const [busy, setBusy] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [choice, setChoice] = useState<Record<number, string>>({});

  const load = useCallback(async () => {
    const { data } = await supabase.from("property_photos").select("id, photo_type, image_url, file_name").eq("property_id", propertyId).like("photo_type", "Photo %");
    setRows(importedPhotos((data as PhotoRow[]) ?? []));
  }, [propertyId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    // a photo was changed elsewhere on the page (for example a watermark removed): show the new picture
    window.addEventListener(PHOTOS_CHANGED_EVENT, load);
    return () => window.removeEventListener(PHOTOS_CHANGED_EVENT, load);
  }, [load]);

  async function remove(row: PhotoRow) {
    if (!window.confirm(`Delete ${row.photo_type}? The picture is removed for good.`)) return;
    setBusy(row.id);
    setError("");
    const files = filesFor(row.image_url);
    const { error: e } = await supabase.from("property_photos").delete().eq("id", row.id);
    if (e) setError("Could not delete the photo.");
    else if (files) await supabase.storage.from(files.bucket).remove(files.paths);
    setBusy(null);
    await load();
  }

  /** Copies one imported photo into a slot and removes the imported copy. Throws a plain message if it fails. */
  async function moveOne(row: PhotoRow, slot: string, replacing: boolean) {
    const plan = movePlan({ propertyId, slot, slots, from: filesFor(row.image_url) });
    if (!plan) throw new Error("that photo cannot be moved to this slot");
    const store = supabase.storage.from(BUCKET);
    // an old photo in the slot is cleared first, so the copy cannot clash with it
    if (replacing) await store.remove(plan.copies.map((c) => c.to));
    for (const c of plan.copies) {
      const { error: copyError } = await store.copy(c.from, c.to);
      // the mid-size and small copies are optional; the main picture must copy
      if (copyError && c === plan.copies[0]) throw new Error(copyError.message);
    }
    const { data: pub } = store.getPublicUrl(plan.mainPath);
    const { error: rowError } = await supabase
      .from("property_photos")
      .upsert({ property_id: propertyId, photo_type: slot, image_url: `${pub.publicUrl}?t=${nowMs()}`, file_name: plan.file }, { onConflict: "property_id,photo_type" });
    if (rowError) throw new Error(rowError.message);
    // the imported copy is no longer needed
    await supabase.from("property_photos").delete().eq("id", row.id);
    const old = filesFor(row.image_url);
    if (old) await store.remove(old.paths);
  }

  /**
   * Moves every photo that has a slot chosen (or only one photo), in one go. The page stays where it is:
   * the slots above refresh themselves, so you can carry on choosing the next photos.
   */
  async function moveSelected(onlyId?: number) {
    const chosen = rows.filter((r) => choice[r.id] && (onlyId === undefined || r.id === onlyId));
    const check = checkMoves(chosen.map((r) => ({ id: r.id, slot: choice[r.id] })), slots);
    if (!check.ok) return setError(check.error);
    setBusy(onlyId ?? -1);
    setError("");
    setNote("");
    try {
      const { data: existing } = await supabase.from("property_photos").select("photo_type").eq("property_id", propertyId).in("photo_type", chosen.map((r) => choice[r.id]));
      const taken = ((existing ?? []) as { photo_type: string }[]).map((x) => x.photo_type);
      if (taken.length > 0 && !window.confirm(`${taken.join(", ")} already ${taken.length === 1 ? "has a photo" : "have photos"}. Replace ${taken.length === 1 ? "it" : "them"}?`)) {
        setBusy(null);
        return;
      }
      let moved = 0;
      let failure = "";
      for (const r of chosen) {
        try {
          await moveOne(r, choice[r.id], taken.includes(choice[r.id]));
          moved++;
        } catch (e) {
          failure = `Could not move ${r.photo_type}: ${e instanceof Error ? e.message : "unknown error"}`;
          break;
        }
      }
      setChoice({});
      await load();
      window.dispatchEvent(new CustomEvent(PHOTOS_CHANGED_EVENT));
      if (moved > 0) setNote(`Moved ${moved} photo${moved === 1 ? "" : "s"} to the slots above.`);
      if (failure) setError(failure);
    } finally {
      setBusy(null);
    }
  }

  async function save(row: PhotoRow) {
    if (!row.image_url) return;
    setBusy(row.id);
    setError("");
    try {
      await savePhoto(row.image_url, photoFileName(row.photo_type ?? "photo", propertyId));
    } catch {
      setError("Could not save the photo.");
    }
    setBusy(null);
  }

  if (rows.length === 0) return null;

  return (
    <div className="mt-8" data-testid="imported-photos">
      <h3 className="mb-1 text-xl font-semibold text-black">Imported photos</h3>
      <p className="mb-4 text-sm text-gray-600">From a co-broke agent&apos;s Facebook post. They have no room names. Choose a slot under each photo you want to keep, then press Move. You can choose several photos and move them all in one go. Delete any you should not use.</p>
      {error && <p role="alert" className="mb-3 text-sm font-semibold text-red-700">{error}</p>}
      {note && !error && <p role="status" className="mb-3 text-sm font-semibold text-emerald-700">{note}</p>}
      {rows.filter((r) => choice[r.id]).length > 0 && (
        <button
          type="button"
          onClick={() => moveSelected()}
          disabled={busy !== null}
          className="mb-4 min-h-12 w-full rounded-lg bg-black px-4 text-base font-semibold text-white disabled:opacity-50 sm:w-auto"
          data-testid="move-all"
        >
          {busy === -1 ? "Moving…" : `Move ${rows.filter((r) => choice[r.id]).length} selected photo${rows.filter((r) => choice[r.id]).length === 1 ? "" : "s"}`}
        </button>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((r) => (
          <div key={r.id} className="rounded-lg border p-3">
            <p className="mb-2 text-sm font-semibold text-black">{r.photo_type}</p>
            <ThumbImg src={r.image_url!} alt={r.photo_type ?? "Photo"} className="h-40 w-full rounded object-cover" />
            <div className="mt-3 flex gap-2">
              <select
                aria-label={`Use ${r.photo_type} as`}
                value={choice[r.id] ?? ""}
                onChange={(e) => setChoice((cur) => ({ ...cur, [r.id]: e.target.value }))}
                disabled={busy !== null || slots.length === 0}
                className="min-h-11 min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-2 text-sm text-black"
              >
                <option value="">Use as…</option>
                {slots.map((sl) => (
                  <option key={sl} value={sl}>{sl}</option>
                ))}
              </select>
              <button type="button" onClick={() => moveSelected(r.id)} disabled={busy !== null || !choice[r.id]} className="min-h-11 rounded-lg bg-black px-3 text-sm font-semibold text-white disabled:opacity-40">Move</button>
            </div>
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={() => save(r)} disabled={busy !== null} className="min-h-11 flex-1 rounded-lg border border-gray-300 text-sm font-semibold text-black disabled:opacity-50">Save to phone</button>
              <button type="button" onClick={() => remove(r)} disabled={busy !== null} className="min-h-11 flex-1 rounded-lg border border-gray-300 text-sm font-semibold text-red-800 disabled:opacity-50">Delete</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
