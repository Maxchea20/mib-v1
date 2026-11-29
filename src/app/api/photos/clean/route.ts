import { NextResponse } from "next/server";
import { createClient as createAdmin } from "@supabase/supabase-js";
import OpenAI, { toFile } from "openai";
import sharp from "sharp";
import { requireUser } from "@/lib/apiAuth";
import { createClient } from "@/lib/supabase/server";
import {
  BUCKET, CACHE_SECONDS, MAIN_MAX, MAIN_QUALITY, MEDIUM_MAX, MEDIUM_QUALITY, THUMB_MAX, THUMB_QUALITY, parsePhotoUrl,
} from "@/lib/photoSize";
import { CLEAN_PROMPT, cleanRect, editSize, featherAlpha, originalPath, padRect, toPixels } from "@/lib/cleanPhoto";
import { imageModels, isModelAccessError } from "@/lib/verticalPhoto";

/*
|--------------------------------------------------------------------------
| REMOVE A BANNER OR WATERMARK
|--------------------------------------------------------------------------
|
|   mode "clean"    the box you drew is filled in by OpenAI with the surrounding scene; the rest of the photo is
|                   put back exactly as it was. The untouched original is kept the first time.
|   mode "restore"  puts the kept original back.
|
| The photo is looked up by id for THIS listing, as the logged-in user (RLS applies).
|
*/

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const admin = () =>
  createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
const bad = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
const nowMs = () => Date.now();

async function download(url: string): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Could not load the photo (${res.status}).`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > 25 * 1024 * 1024) throw new Error("The photo is too large (over 25 MB).");
  return buf;
}

/** Saves the main photo and its mid-size and small copies, like every other photo in MIB. */
async function saveAll(db: ReturnType<typeof admin>, propertyId: number, name: string, ext: string, buf: Buffer) {
  const resized = (max: number, q: number) =>
    sharp(buf).rotate().resize({ width: max, height: max, fit: "inside", withoutEnlargement: true }).jpeg({ quality: Math.round(q * 100), mozjpeg: true, progressive: true }).toBuffer();
  const [main, medium, thumb] = await Promise.all([resized(MAIN_MAX, MAIN_QUALITY), resized(MEDIUM_MAX, MEDIUM_QUALITY), resized(THUMB_MAX, THUMB_QUALITY)]);
  const up = (path: string, b: Buffer) => db.storage.from(BUCKET).upload(path, b, { upsert: true, contentType: "image/jpeg", cacheControl: CACHE_SECONDS });
  // the main picture keeps the path it had, whatever its old extension, so the listing's address stays valid
  const results = await Promise.all([up(`${propertyId}/${name}${ext}`, main), up(`${propertyId}/medium/${name}.jpg`, medium), up(`${propertyId}/thumb/${name}.jpg`, thumb)]);
  const failed = results.find((r) => r.error);
  if (failed?.error) throw new Error(`Upload failed: ${failed.error.message}`);
}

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
  const photoId = Number(body.photoId);
  if (!Number.isSafeInteger(propertyId) || propertyId <= 0 || !Number.isSafeInteger(photoId) || photoId <= 0) return bad("Choose a photo.");
  const mode = body.mode === "restore" ? "restore" : "clean";

  const supabase = await createClient();
  const { data: row } = await supabase.from("property_photos").select("id,image_url").eq("id", photoId).eq("property_id", propertyId).maybeSingle();
  const p = parsePhotoUrl(row?.image_url as string | null);
  if (!row || !p) return bad("Photo not found for this listing.", 404);
  const db = admin();
  const backup = originalPath(propertyId, `${p.name}.jpg`);

  try {
    /* ------------------------------------------------------------ restore */
    if (mode === "restore") {
      const { data: kept, error: keptError } = await db.storage.from(BUCKET).download(backup);
      if (keptError || !kept) return bad("No original was kept for this photo.", 404);
      await saveAll(db, propertyId, p.name, p.ext || ".jpg", Buffer.from(await kept.arrayBuffer()));
      const url = `${p.base}${p.path}?t=${nowMs()}`;
      await db.from("property_photos").update({ image_url: url }).eq("id", photoId);
      return NextResponse.json({ ok: true, url });
    }

    /* -------------------------------------------------------------- clean */
    if (!process.env.OPENAI_API_KEY) return bad("OpenAI is not set up on the server.", 500);
    const rect = cleanRect(body.rect);
    if (!rect) return bad("Drag a box over the banner or watermark first.");

    const original = await download(`${p.base}${p.path}`);
    const oriented = await sharp(original, { failOn: "none" }).rotate().toBuffer();
    const meta = await sharp(oriented).metadata();
    const W = meta.width ?? 0, H = meta.height ?? 0;
    if (W < 50 || H < 50) return bad("That photo cannot be edited.");

    // keep the untouched original, once
    await db.storage.from(BUCKET).upload(backup, original, { upsert: false, contentType: "image/jpeg", cacheControl: CACHE_SECONDS });

    const area = padRect(rect);
    const { size, width: cw, height: ch } = editSize(W, H);
    const canvas = await sharp(oriented).resize(cw, ch, { fit: "fill" }).removeAlpha().png().toBuffer();
    const box = toPixels(area, cw, ch);
    // the mask: see-through where OpenAI may draw (the box), solid everywhere else
    const raw = Buffer.alloc(cw * ch * 4, 0);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) raw[(y * cw + x) * 4 + 3] = x >= box.left && x < box.left + box.width && y >= box.top && y < box.top + box.height ? 0 : 255;
    const mask = await sharp(raw, { raw: { width: cw, height: ch, channels: 4 } }).png().toBuffer();

    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 52_000, maxRetries: 0 });
    let out: Awaited<ReturnType<typeof openai.images.edit>> | null = null;
    let lastModelError = "";
    for (const model of imageModels(process.env.OPENAI_IMAGE_MODEL)) {
      try {
        out = await openai.images.edit({
          model,
          image: await toFile(canvas, "photo.png", { type: "image/png" }),
          mask: await toFile(mask, "mask.png", { type: "image/png" }),
          prompt: CLEAN_PROMPT,
          size,
          n: 1,
        });
        break;
      } catch (e) {
        const status = (e as { status?: number }).status;
        const msg = e instanceof Error ? e.message : "";
        if (!isModelAccessError(status, msg)) throw e;
        lastModelError = msg;
      }
    }
    if (!out) throw new Error(`Your OpenAI account cannot use any image model yet (${lastModelError}). In OpenAI, open Settings > Organization > General and choose Verify Organization.`);
    const b64 = (out as { data?: { b64_json?: string }[] }).data?.[0]?.b64_json;
    if (!b64) throw new Error("OpenAI did not return a picture.");

    // Only the box is taken from OpenAI's picture, then faded into the real photo. Everything else stays exactly as it was.
    const filled = await sharp(Buffer.from(b64, "base64")).resize(cw, ch, { fit: "fill" }).removeAlpha().toBuffer();
    const real = toPixels(area, W, H);
    const patch = await sharp(filled)
      .extract(box)
      .resize(real.width, real.height, { fit: "fill" })
      .removeAlpha()
      .joinChannel(Buffer.from(featherAlpha(real.width, real.height)), { raw: { width: real.width, height: real.height, channels: 1 } })
      .png()
      .toBuffer();
    const final = await sharp(oriented).composite([{ input: patch, left: real.left, top: real.top }]).jpeg({ quality: 92, mozjpeg: true }).toBuffer();

    await saveAll(db, propertyId, p.name, p.ext || ".jpg", final);
    const url = `${p.base}${p.path}?t=${nowMs()}`;
    await db.from("property_photos").update({ image_url: url }).eq("id", photoId);
    return NextResponse.json({ ok: true, url });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Could not edit the photo.";
    console.error("Clean photo error:", message);
    return bad(/timed out|timeout/i.test(message) ? "OpenAI took too long. Try again." : message, 500);
  }
}
