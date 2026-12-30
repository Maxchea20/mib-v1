import sharp from "sharp";
import { applyFix, layoutFor, measure, type Shape } from "./enhancePhoto";

/** Makes the enhanced picture (a PNG, so nothing is lost before it is saved). Server only. */
export async function renderEnhanced(input: Buffer, shape: Shape): Promise<{ png: Buffer; width: number; height: number; mode: string }> {
  const upright = await sharp(input, { failOn: "none" }).rotate().flatten({ background: "#ffffff" }).toColourspace("srgb").png({ compressionLevel: 1 }).toBuffer();
  const { width: W = 0, height: H = 0 } = await sharp(upright).metadata();
  if (W < 50 || H < 50) throw new Error("That photo is too small to enhance.");
  const lay = layoutFor(W, H, shape);

  const sample = await sharp(upright).extract(lay.cut).resize(320, 320, { fit: "inside" }).removeAlpha().raw().toBuffer();
  const fix = measure(sample);

  const { data, info } = await sharp(upright).extract(lay.cut).resize(lay.inner.width, lay.inner.height, { fit: "fill", kernel: "lanczos3" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  applyFix(data, fix);
  const raw = { width: info.width, height: info.height, channels: 3 as const };
  let pic = await sharp(data, { raw }).modulate({ saturation: 1.06 }).sharpen({ sigma: 0.9, m1: 0.4, m2: 1.6 }).png({ compressionLevel: 1 }).toBuffer();

  if (lay.mode === "whole" && (lay.inner.width < lay.width || lay.inner.height < lay.height)) {
    const back = await sharp(pic).resize(200, 150, { fit: "cover" }).blur(8).modulate({ brightness: 0.85 }).png().toBuffer();
    const smooth = await sharp(back).resize(lay.width, lay.height, { fit: "fill", kernel: "cubic" }).blur(12).png({ compressionLevel: 1 }).toBuffer();
    pic = await sharp(smooth).composite([{ input: pic, left: lay.inner.left, top: lay.inner.top }]).removeAlpha().png({ compressionLevel: 1 }).toBuffer();
  }
  return { png: pic, width: lay.width, height: lay.height, mode: lay.mode };
}
