import { createClient as createAdmin } from "@supabase/supabase-js";
import sharp from "sharp";
import { BUCKET, CACHE_SECONDS, MAIN_MAX, MAIN_QUALITY, MEDIUM_MAX, MEDIUM_QUALITY, THUMB_MAX, THUMB_QUALITY } from "./photoSize";

/* Saving a listing photo from the server (Remove watermark, Enhance photo, List from my phone). Server only. */

export const storageAdmin = () =>
  createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

export async function downloadPhoto(url: string): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Could not load the photo (${res.status}).`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > 25 * 1024 * 1024) throw new Error("The photo is too large (over 25 MB).");
  return buf;
}

/**
 * True for an upright JPEG of 1600 px or less with no hidden details (EXIF or XMP, such as where it was taken).
 * It is stored exactly as it is, because saving a JPEG again only makes it worse.
 */
export async function canKeepAsIs(buf: Buffer): Promise<boolean> {
  if (buf.length > 1_200_000) return false;
  const m = await sharp(buf, { failOn: "none" }).metadata();
  return m.format === "jpeg" && Math.max(m.width ?? 0, m.height ?? 0) <= MAIN_MAX && !m.exif && !m.xmp && (m.orientation ?? 1) === 1;
}

/** Saves the main photo and its mid-size and small copies, like every other photo in MIB. */
export async function saveAll(db: ReturnType<typeof storageAdmin>, propertyId: number, name: string, ext: string, buf: Buffer, mainQuality = MAIN_QUALITY) {
  const resized = (max: number, q: number) =>
    sharp(buf, { failOn: "none" }).rotate().resize({ width: max, height: max, fit: "inside", withoutEnlargement: true }).jpeg({ quality: Math.round(q * 100), mozjpeg: true, progressive: true }).toBuffer();
  const [main, medium, thumb] = await Promise.all([
    canKeepAsIs(buf).then((keep) => (keep ? buf : resized(MAIN_MAX, mainQuality))),
    resized(MEDIUM_MAX, MEDIUM_QUALITY),
    resized(THUMB_MAX, THUMB_QUALITY),
  ]);
  const up = (path: string, b: Buffer) => db.storage.from(BUCKET).upload(path, b, { upsert: true, contentType: "image/jpeg", cacheControl: CACHE_SECONDS });
  // the main picture keeps the path it had, whatever its old extension, so the listing's address stays valid
  const results = await Promise.all([up(`${propertyId}/${name}${ext}`, main), up(`${propertyId}/medium/${name}.jpg`, medium), up(`${propertyId}/thumb/${name}.jpg`, thumb)]);
  const failed = results.find((r) => r.error);
  if (failed?.error) throw new Error(`Upload failed: ${failed.error.message}`);
}
