import sharp from "sharp";

/*
| Pictures for the two hook animations FFmpeg cannot draw by itself: the typewriter
| (the words uncovered letter by letter, line by line) and the light behind "glow".
*/

/** The rows that hold words, as [first, last + 1]. Small gaps (dots, accents) do not split a line. */
export function linesOf(rows: boolean[], minGap = 6): [number, number][] {
  const out: [number, number][] = [];
  rows.forEach((on, y) => {
    if (!on) return;
    const last = out[out.length - 1];
    if (last && y - last[1] < minGap) last[1] = y + 1;
    else out.push([y, y + 1]);
  });
  return out;
}

/** Writes <prefix>000.png, 001.png ... The last one shows every word. Returns how many were written. */
export async function typewriterFrames(words: Buffer, count: number, prefix: string): Promise<number> {
  const { data, info } = await sharp(words).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const alpha = (x: number, y: number) => data[(y * w + x) * 4 + 3];

  // Only solid pixels count, so a soft glow does not join two lines.
  const rows = Array.from({ length: h }, (_, y) => {
    for (let x = 0; x < w; x += 2) if (alpha(x, y) > 200) return true;
    return false;
  });
  // A dot over an i or a comma is a thin band: join it to its neighbour instead of typing it as a line.
  const found = linesOf(rows);
  const tall = Math.max(1, ...found.map(([a, b]) => b - a)) * 0.45;
  const lines = found.filter(([a, b]) => b - a >= tall);
  if (lines.length === 0) lines.push([0, h]);

  const spans = lines.map(([a, b], i) => {
    let x0 = w, x1 = 0;
    for (let y = a; y < b; y += 2) for (let x = 0; x < w; x += 2) if (alpha(x, y) > 200) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
    // each line owns everything up to half way to the next one
    const top = i === 0 ? 0 : Math.round((lines[i - 1][1] + a) / 2);
    const bottom = i === lines.length - 1 ? h : Math.round((b + lines[i + 1][0]) / 2);
    return { top, bottom, x0, x1: Math.max(x1, x0 + 1) };
  });
  const total = spans.reduce((n, s) => n + s.x1 - s.x0, 0);

  await Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const frame = Buffer.from(data);
      if (i < count - 1) {
        let left = (total * (i + 1)) / count;
        for (const s of spans) {
          const shown = Math.max(0, Math.min(s.x1 - s.x0, left));
          left -= s.x1 - s.x0;
          const from = shown <= 0 ? 0 : shown >= s.x1 - s.x0 ? w : Math.round(s.x0 + shown);
          for (let y = s.top; y < s.bottom; y++) frame.fill(0, (y * w + from) * 4, (y + 1) * w * 4);
        }
      }
      await sharp(frame, { raw: { width: w, height: h, channels: 4 } }).png({ compressionLevel: 1 }).toFile(`${prefix}${String(i).padStart(3, "0")}.png`);
    })
  );
  return count;
}

/** The shape of the words in one colour, blurred. Made at a quarter of the size, which is much faster and looks the same. */
async function softShape(words: Buffer, color: string, blurPx: number, gain: number): Promise<Buffer> {
  const { width, height } = await sharp(words).metadata();
  const w = Math.round(width! / 4), h = Math.round(height! / 4);
  const small = await sharp(words).ensureAlpha().extractChannel(3).resize(w, h).blur(Math.max(0.5, blurPx / 4)).linear(gain, 0).toColourspace("b-w").raw().toBuffer();
  const tinted = await sharp({ create: { width: w, height: h, channels: 3, background: color } }).joinChannel(small, { raw: { width: w, height: h, channels: 1 } }).png().toBuffer();
  return sharp(tinted).resize(width!, height!, { fit: "fill", kernel: "cubic" }).png({ compressionLevel: 1 }).toBuffer();
}

/** The words with their style's glow or shadow behind them. */
export async function addHalo(words: Buffer, halo: { color: string; em: number[]; drop?: number }, size: number): Promise<Buffer> {
  const layers = await Promise.all(halo.em.map((em) => softShape(words, halo.color, em * size, 1.5)));
  const { width, height } = await sharp(words).metadata();
  return sharp({ create: { width: width!, height: height!, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([...(await Promise.all(layers.map((input) => shift(input, Math.round((halo.drop ?? 0) * size))))).map((input) => ({ input })), { input: words }])
    .png({ compressionLevel: 1 })
    .toBuffer();
}

/** The picture moved down by this many pixels, still the same size. */
async function shift(png: Buffer, down: number): Promise<Buffer> {
  if (down <= 0) return png;
  const { width, height } = await sharp(png).metadata();
  const cut = await sharp(png).extract({ left: 0, top: 0, width: width!, height: height! - down }).toBuffer();
  return sharp(cut).extend({ top: down, background: { r: 0, g: 0, b: 0, alpha: 0 } }).png({ compressionLevel: 1 }).toBuffer();
}

/** The light for the Glow animation, as its own picture. */
export async function glowBehind(words: Buffer, color: string, file: string): Promise<void> {
  await sharp(await softShape(words, color, 30, 2.4)).png({ compressionLevel: 1 }).toFile(file);
}
