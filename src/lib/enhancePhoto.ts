/*
|--------------------------------------------------------------------------
| ENHANCE A PHOTO: BRIGHTNESS, COLOUR BALANCE, SHARPNESS, 4:3 (pure, unit-tested)
|--------------------------------------------------------------------------
|
| Only light, colour, sharpness and shape are changed. Nothing is drawn, added or removed (no AI), so the photo
| still shows the real property. The photo as it was is kept, so it can be put back.
|
*/

export const RATIO = 4 / 3;
export const OUT_WIDTH = 1600;
export const OUT_HEIGHT = 1200;
/** A small photo is made at most this much bigger: more only makes it look soft. */
export const MAX_ENLARGE = 1.6;

export type Shape = "auto" | "crop" | "whole" | "keep";
export const SHAPES: { value: Shape; label: string }[] = [
  { value: "auto", label: "4:3 (best for each photo)" },
  { value: "crop", label: "4:3, cut the edges" },
  { value: "whole", label: "4:3, whole photo with soft sides" },
  { value: "keep", label: "Keep its shape" },
];
export const cleanShape = (v: unknown): Shape => (SHAPES.some((s) => s.value === v) ? (v as Shape) : "auto");

export type Layout = {
  mode: "crop" | "whole" | "keep";
  /** the finished picture */
  width: number;
  height: number;
  /** the part of the photo that is used, in the photo's own pixels */
  cut: { left: number; top: number; width: number; height: number };
  /** where the photo sits in the finished picture (smaller than it only in "whole") */
  inner: { left: number; top: number; width: number; height: number };
};

/**
 * How the photo is placed. "auto" cuts the edges of a photo that is close to 4:3 or a normal wide photo (16:9), and
 * keeps a tall or very wide photo whole, with soft blurred sides, because cutting it would lose too much.
 */
export function layoutFor(width: number, height: number, shape: Shape): Layout {
  const ratio = width / Math.max(1, height);
  const mode = shape === "auto" ? (ratio >= 1.15 && ratio <= 1.85 ? "crop" : "whole") : shape;
  const whole = { left: 0, top: 0, width, height };

  if (mode === "keep") {
    const scale = Math.min(OUT_WIDTH / Math.max(width, height), MAX_ENLARGE);
    const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
    return { mode, width: w, height: h, cut: whole, inner: { left: 0, top: 0, width: w, height: h } };
  }
  if (mode === "crop") {
    const cw = Math.min(width, Math.round(height * RATIO)), ch = Math.min(height, Math.round(width / RATIO));
    const cut = { left: Math.floor((width - cw) / 2), top: Math.floor((height - ch) / 2), width: cw, height: ch };
    const w = Math.min(OUT_WIDTH, Math.round((cw * MAX_ENLARGE) / 4) * 4) || 4;
    const h = Math.round(w / RATIO);
    return { mode, width: w, height: h, cut, inner: { left: 0, top: 0, width: w, height: h } };
  }
  const fit = Math.min(OUT_WIDTH / width, OUT_HEIGHT / height, MAX_ENLARGE);
  const iw = Math.max(1, Math.round(width * fit)), ih = Math.max(1, Math.round(height * fit));
  const w = Math.min(OUT_WIDTH, Math.ceil(Math.max(iw, ih * RATIO) / 4) * 4);
  const h = Math.round(w / RATIO);
  const innerW = Math.min(iw, w), innerH = Math.min(ih, h);
  return { mode, width: w, height: h, cut: whole, inner: { left: Math.floor((w - innerW) / 2), top: Math.floor((h - innerH) / 2), width: innerW, height: innerH } };
}

export type Fix = { gains: [number, number, number]; low: number; high: number; gamma: number; shadows: number };

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

/**
 * What a photo needs, measured on its pixels (RGB, 3 bytes each).
 *   colour   walls, ceilings, concrete and clouds should be neutral. If they lean green, yellow or blue, the lean is
 *            taken out, gently. A photo with almost no such area (grass, a red roof) keeps its colours.
 *   light    dark photos are lifted, flat ones get their contrast back. A bright photo is never made darker.
 */
export function measure(rgb: Uint8Array): Fix {
  const n = Math.floor(rgb.length / 3);
  const hist = new Uint32Array(256);
  let nr = 0, ng = 0, nb = 0, nn = 0;
  for (let i = 0; i < n; i++) {
    const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
    const l = luma(r, g, b);
    hist[Math.min(255, Math.round(l))]++;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    if (l > 90 && max < 250 && (max - min) / max < 0.22) {
      nr += r; ng += g; nb += b; nn++;
    }
  }
  if (n === 0) return { gains: [1, 1, 1], low: 0, high: 255, gamma: 1, shadows: 0 };

  const at = (part: number) => {
    let sum = 0;
    for (let v = 0; v < 256; v++) if ((sum += hist[v]) >= part * n) return v;
    return 255;
  };
  const low = Math.min(at(0.005) * 0.5, 12); // only the haze: dark corners keep their detail
  const high = Math.max(at(0.995), 215); // never burn a dim photo
  const mid = clamp((at(0.5) - low) / Math.max(1, high - low), 0.02, 0.98);
  // dark middle -> lifted towards 0.5, at most to gamma 0.7
  const gamma = mid < 0.5 ? clamp(Math.log(0.5) / Math.log(mid), 0.7, 1) : 1;
  // dark corners -> opened up, without touching the bright parts
  const quarter = Math.pow(clamp((at(0.25) - low) / Math.max(1, high - low), 0, 1), gamma);
  const shadows = clamp((0.36 - quarter) * 2.5, 0, 0.6);

  let gains: [number, number, number] = [1, 1, 1];
  if (nn / n > 0.04) {
    const mean = luma(nr / nn, ng / nn, nb / nn);
    const gain = (sum: number) => clamp(1 + (mean / Math.max(1, sum / nn) - 1) * 0.75, 0.88, 1.14);
    gains = [gain(nr), gain(ng), gain(nb)];
  }
  return { gains, low, high, gamma, shadows };
}

/** The look-up table of one colour channel (0 = red, 1 = green, 2 = blue). Always rising, so no odd colour bands. */
export function curve(fix: Fix, channel: 0 | 1 | 2): Uint8Array {
  const t = new Uint8Array(256);
  for (let v = 0; v < 256; v++) {
    const x = clamp((v * fix.gains[channel] - fix.low) / Math.max(1, fix.high - fix.low), 0, 1);
    const y = Math.pow(x, fix.gamma);
    t[v] = Math.round(255 * Math.min(1, y + fix.shadows * y * Math.pow(1 - y, 3)));
  }
  return t;
}

/** Applies the curves to RGB pixels, in place. */
export function applyFix(rgb: Uint8Array, fix: Fix): void {
  const r = curve(fix, 0), g = curve(fix, 1), b = curve(fix, 2);
  for (let i = 0; i + 2 < rgb.length; i += 3) {
    rgb[i] = r[rgb[i]];
    rgb[i + 1] = g[rgb[i + 1]];
    rgb[i + 2] = b[rgb[i + 2]];
  }
}

/** The "?t=" number of a photo address, which changes with every new picture. */
export const versionOf = (query: string | null | undefined) => /[?&]t=(\d+)/.exec(query ?? "")?.[1] ?? null;

/**
 * Where the photo is kept as it was before it was enhanced. The name carries the version of the ENHANCED photo, so a
 * photo that was replaced or edited since can never be mistaken for it (and an old picture is never put back).
 */
export const beforePath = (propertyId: number | string, name: string, version: string | number) => `${propertyId}/before-enhance/${name}-${version}.jpg`;
