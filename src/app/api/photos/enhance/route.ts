import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { createClient } from "@/lib/supabase/server";
import { BUCKET, CACHE_SECONDS, parsePhotoUrl } from "@/lib/photoSize";
import { beforePath, cleanShape, versionOf } from "@/lib/enhancePhoto";
import { renderEnhanced } from "@/lib/enhanceRender";
import { downloadPhoto, saveAll, storageAdmin } from "@/lib/photoStore";
import sharp from "sharp";

/*
|--------------------------------------------------------------------------
| ENHANCE A PHOTO (light, colour balance, sharpness, 4:3). No AI, no cost.
|--------------------------------------------------------------------------
|
|   mode "status"   which photos of the listing are enhanced now
|   mode "preview"  the enhanced picture, nothing is saved
|   mode "enhance"  saves it. The photo as it was is kept, and enhancing again starts from that one.
|   mode "restore"  puts back the photo as it was before
|
| The photo is looked up by id for THIS listing, as the logged-in user (RLS applies).
|
*/

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const bad = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
const isId = (n: number) => Number.isSafeInteger(n) && n > 0;

export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return bad("Invalid request.");
  }
  const propertyId = Number(body.propertyId);
  if (!isId(propertyId)) return bad("Missing listing.");
  const mode = String(body.mode ?? "");
  if (!["status", "preview", "enhance", "restore"].includes(mode)) return bad("Invalid request.");

  const supabase = await createClient();
  const db = storageAdmin();
  const store = db.storage.from(BUCKET);

  try {
    if (mode === "status") {
      const { data: rows } = await supabase.from("property_photos").select("id,image_url").eq("property_id", propertyId);
      const { data: kept } = await store.list(`${propertyId}/before-enhance`, { limit: 1000 });
      const names = new Set((kept ?? []).map((f) => f.name));
      const enhanced = (rows ?? []).filter((r) => {
        const p = parsePhotoUrl(r.image_url as string | null);
        const v = versionOf(p?.query);
        return p && v && names.has(`${p.name}-${v}.jpg`);
      });
      return NextResponse.json({ enhanced: enhanced.map((r) => r.id) });
    }

    const photoId = Number(body.photoId);
    if (!isId(photoId)) return bad("Choose a photo.");
    const { data: row } = await supabase.from("property_photos").select("id,image_url").eq("id", photoId).eq("property_id", propertyId).maybeSingle();
    const p = parsePhotoUrl(row?.image_url as string | null);
    if (!row || !p) return bad("Photo not found for this listing.", 404);

    // the photo as it was, when the one shown now is an enhanced one
    const version = versionOf(p.query);
    const keptPath = version ? beforePath(propertyId, p.name, version) : null;
    const kept = keptPath ? (await store.download(keptPath)).data : null;
    const before = kept ? Buffer.from(await kept.arrayBuffer()) : null;

    const save = async (picture: Buffer, keep: Buffer | null, quality?: number) => {
      const now = Date.now();
      if (keep) {
        const { error } = await store.upload(beforePath(propertyId, p.name, now), keep, { upsert: true, contentType: "image/jpeg", cacheControl: CACHE_SECONDS });
        if (error) throw new Error(`The original could not be kept, so nothing was changed: ${error.message}`);
      }
      await saveAll(db, propertyId, p.name, p.ext || ".jpg", picture, quality);
      const url = `${p.base}${p.path}?t=${now}`;
      const { error } = await supabase.from("property_photos").update({ image_url: url }).eq("id", photoId);
      if (error) throw new Error(error.message);
      // the old kept copy, and a vertical video copy made from the old picture, are no longer right
      await store.remove([p.verticalPath, ...(before && keptPath ? [keptPath] : [])]);
      return url;
    };

    if (mode === "restore") {
      if (!before) return bad("This photo is not enhanced, so there is nothing to undo.", 404);
      return NextResponse.json({ ok: true, url: await save(before, null) });
    }

    const source = before ?? (await downloadPhoto(`${p.base}${p.path}${p.query}`));
    const out = await renderEnhanced(source, cleanShape(body.shape));
    if (mode === "preview") {
      const small = (b: Buffer) => sharp(b, { failOn: "none" }).rotate().resize({ width: 1000, height: 1000, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
      const [a, b] = await Promise.all([small(source), small(out.png)]);
      const uri = (x: Buffer) => `data:image/jpeg;base64,${x.toString("base64")}`;
      return NextResponse.json({ before: uri(a), after: uri(b) });
    }
    return NextResponse.json({ ok: true, url: await save(out.png, source, 0.88) });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Could not enhance the photo.";
    console.error("Enhance photo error:", message);
    return bad(message, 500);
  }
}
