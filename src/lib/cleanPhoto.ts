/*
|--------------------------------------------------------------------------
| REMOVE A BANNER OR WATERMARK FROM A PHOTO (pure, unit-tested)
|--------------------------------------------------------------------------
|
| You drag a box over the banner or watermark. Only that area is sent to OpenAI to be filled in with the
| surrounding scene; everything outside the box is put back exactly as it was. The first time a photo is
| cleaned, the original is kept in <listing>/original/ so it can be restored.
|
*/

export type Rect = { x: number; y: number; w: number; h: number }; // fractions of the photo, 0 to 1

export const MIN_BOX = 0.02;
/** How much wider than the box the filled area is, so the edge of the mark is covered. */
export const PAD = 0.015;

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** A box from the browser, made safe: numbers only, inside the photo, not tiny. Null when it cannot be used. */
export function cleanRect(raw: unknown): Rect | null {
  const r = raw as Partial<Rect> | null;
  if (!r || ![r.x, r.y, r.w, r.h].every((n) => typeof n === "number" && Number.isFinite(n))) return null;
  const x = clamp01(r.x as number), y = clamp01(r.y as number);
  const w = Math.min(1 - x, clamp01(r.w as number)), h = Math.min(1 - y, clamp01(r.h as number));
  if (w < MIN_BOX || h < MIN_BOX) return null;
  return { x, y, w, h };
}

/** The box widened a little on every side, kept inside the photo. */
export function padRect(r: Rect, pad = PAD): Rect {
  const x = clamp01(r.x - pad), y = clamp01(r.y - pad);
  return { x, y, w: Math.min(1 - x, r.w + 2 * pad), h: Math.min(1 - y, r.h + 2 * pad) };
}

/** The picture size OpenAI works at, chosen from the photo's shape. */
export function editSize(width: number, height: number): { size: "1536x1024" | "1024x1536" | "1024x1024"; width: number; height: number } {
  const ratio = width / Math.max(1, height);
  if (ratio > 1.15) return { size: "1536x1024", width: 1536, height: 1024 };
  if (ratio < 0.87) return { size: "1024x1536", width: 1024, height: 1536 };
  return { size: "1024x1024", width: 1024, height: 1024 };
}

/** The box in whole pixels of an image of this size (at least 1 pixel, inside the image). */
export function toPixels(r: Rect, width: number, height: number) {
  const left = Math.min(width - 1, Math.max(0, Math.round(r.x * width)));
  const top = Math.min(height - 1, Math.max(0, Math.round(r.y * height)));
  return { left, top, width: Math.max(1, Math.min(width - left, Math.round(r.w * width))), height: Math.max(1, Math.min(height - top, Math.round(r.h * height))) };
}

/** How much of the patch is used at each pixel: 0 at the very edge, 1 inside, so the patch blends in without a line. */
export function featherAlpha(width: number, height: number, feather = 8): Uint8Array {
  const a = new Uint8Array(width * height);
  const f = Math.max(1, Math.min(feather, Math.floor(Math.min(width, height) / 2)));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const edge = Math.min(x, y, width - 1 - x, height - 1 - y);
      a[y * width + x] = Math.round(255 * Math.min(1, (edge + 1) / f));
    }
  }
  return a;
}

export const CLEAN_PROMPT =
  "Remove the watermark, logo, banner or text inside the transparent area and fill it in with the surrounding scene, " +
  "matching the textures, colours, lighting and perspective, so it looks like the original photograph without any mark. " +
  "Do not change anything outside the transparent area. Do not add any text, logo, object or person.";

/** Where the untouched original of a cleaned photo is kept, in the same bucket. */
export const originalPath = (propertyId: number | string, fileName: string) => `${propertyId}/original/${fileName}`;
