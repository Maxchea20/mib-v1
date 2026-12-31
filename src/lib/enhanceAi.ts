import OpenAI, { toFile } from "openai";
import sharp from "sharp";
import { emptyShare, EMPTY_COLOUR, ENHANCE_MODEL, ENHANCE_PROMPT, ENHANCE_SIZE, MAX_EMPTY, OUT_HEIGHT, OUT_WIDTH } from "./enhancePhoto";

/** Makes the enhanced 4:3 picture with OpenAI (a PNG, so nothing is lost before it is saved). Server only. */
export async function enhanceWithAi(input: Buffer, apiKey: string): Promise<Buffer> {
  const upright = await sharp(input, { failOn: "none" }).rotate().flatten({ background: "#ffffff" }).toColourspace("srgb").png({ compressionLevel: 1 }).toBuffer();
  const { width = 0, height = 0 } = await sharp(upright).metadata();
  if (width < 50 || height < 50) throw new Error("That photo is too small to enhance.");
  const canvas = await sharp(upright).resize(OUT_WIDTH, OUT_HEIGHT, { fit: "contain", background: EMPTY_COLOUR }).removeAlpha().png().toBuffer();

  // one more try when the connection drops
  const openai = new OpenAI({ apiKey, timeout: 120_000, maxRetries: 1 });
  const out = await openai.images.edit({
    model: ENHANCE_MODEL,
    image: await toFile(canvas, "photo.png", { type: "image/png" }),
    prompt: ENHANCE_PROMPT,
    size: ENHANCE_SIZE,
    quality: "medium",
    output_format: "png",
    n: 1,
  });
  const b64 = out.data?.[0]?.b64_json;
  if (!b64) throw new Error("OpenAI did not return a picture.");
  const picture = await sharp(Buffer.from(b64, "base64")).resize(OUT_WIDTH, OUT_HEIGHT, { fit: "cover" }).removeAlpha().png({ compressionLevel: 1 }).toBuffer();
  const small = await sharp(picture).resize(400, 300, { kernel: "nearest" }).raw().toBuffer();
  if (emptyShare(small) > MAX_EMPTY) throw new Error("The AI did not fill the whole picture, so nothing was changed. Try this photo again.");
  return picture;
}
