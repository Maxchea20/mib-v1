/*
|--------------------------------------------------------------------------
| FREE MOVE PREVIEW
|--------------------------------------------------------------------------
|
| Shows, on the flat photo and for no credits, how a camera move will be
| framed: its direction, how far it travels and how fast. It is a simple
| zoom and slide of the still photo. The real AI clip adds depth, so it will
| look smoother and more 3D than this preview. Every keyframe is scaled up
| just enough that the photo's edges never show.
|
*/
import type { Move, Strength } from "./models";

export type Frame = { scale: number; x: number; y: number; rotate: number; blur: number };
/** `via` is an optional middle frame (halfway), for moves that go out and come back. */
export type PreviewPath = { from: Frame; via?: Frame; to: Frame; easing: string; speed: number };

const K: Record<Strength, number> = { subtle: 0.5, normal: 1, strong: 2.2 };
const f = (x = 0, y = 0, scale = 1, rotate = 0, blur = 0): Frame => ({ scale, x, y, rotate, blur });

/** Scale needed so a photo shifted by x, y (percent) and turned by rotate (degrees) still fills its frame. */
export function coverScale(x: number, y: number, rotate: number): number {
  return 1 + (2 * Math.max(Math.abs(x), Math.abs(y))) / 100 + Math.abs(rotate) * 0.03 + 0.01;
}

const fit = (fr: Frame): Frame => ({ ...fr, scale: Math.max(fr.scale, coverScale(fr.x, fr.y, fr.rotate)) });

export function previewPath(move: Move, strength: Strength): PreviewPath {
  const k = K[strength];
  const calm = "cubic-bezier(0.45, 0, 0.55, 1)";
  let from = f();
  let to = f();
  let via: Frame | undefined;
  let easing = calm;
  let speed = 1;
  switch (move) {
    case "walk-in":
      from = f(0, 0, 1);
      to = f(0, -1.5 * k, 1 + 0.3 * k);
      break;
    case "zoom-in":
      from = f(0, 0, 1);
      to = f(0, 0, 1 + 0.22 * k);
      break;
    case "zoom-out":
      from = f(0, 0, 1 + 0.22 * k);
      to = f(0, 0, 1);
      break;
    case "pan-right":
      from = f(7 * k, 0, 1.05);
      to = f(-7 * k, 0, 1.05);
      break;
    case "pan-left":
      from = f(-7 * k, 0, 1.05);
      to = f(7 * k, 0, 1.05);
      break;
    case "tilt-up":
      from = f(0, -7 * k, 1.05);
      to = f(0, 7 * k, 1.05);
      break;
    case "tilt-down":
      from = f(0, 7 * k, 1.05);
      to = f(0, -7 * k, 1.05);
      break;
    case "orbit-left":
      from = f(5 * k, 0, 1.08, -1.2 * k);
      to = f(-5 * k, 0, 1.08, 1.2 * k);
      break;
    case "orbit-right":
      from = f(-5 * k, 0, 1.08, 1.2 * k);
      to = f(5 * k, 0, 1.08, -1.2 * k);
      break;
    case "rise":
      from = f(0, -4 * k, 1 + 0.25 * k);
      to = f(0, 3 * k, 1.04);
      break;
    case "push-fast":
      from = f(0, 0, 1);
      to = f(0, 0, 1 + 0.4 * k);
      easing = "cubic-bezier(0.55, 0, 1, 0.45)";
      speed = 0.6;
      break;
    case "whip-pan":
      from = f(14 * k, 0, 1.05, 0, 0);
      via = f(0, 0, 1.05, 0, 6);
      to = f(-14 * k, 0, 1.05, 0, 0);
      easing = "cubic-bezier(0.7, 0, 0.3, 1)";
      speed = 0.5;
      break;
    case "glide-past":
      from = f(9 * k, 0, 1.1);
      to = f(-9 * k, 0, 1.28 + 0.05 * k);
      break;
    case "zoom-in-out":
      from = f(0, 0, 1);
      via = f(0, 0, 1 + 0.22 * k);
      to = f(0, 0, 1);
      break;
    case "sweep-right":
      from = f(-7 * k, 0, 1.05);
      via = f(7 * k, 0, 1.05);
      to = f(-7 * k, 0, 1.05);
      break;
    case "sweep-left":
      from = f(7 * k, 0, 1.05);
      via = f(-7 * k, 0, 1.05);
      to = f(7 * k, 0, 1.05);
      break;
    case "still":
      from = f(0, 0, 1);
      to = f(0, 0, 1.02);
      break;
  }
  return { from: fit(from), ...(via ? { via: fit(via) } : {}), to: fit(to), easing, speed };
}

/** The CSS transform for one frame. */
export function frameCss(fr: Frame): { transform: string; filter: string } {
  return {
    transform: `translate(${fr.x}%, ${fr.y}%) rotate(${fr.rotate}deg) scale(${fr.scale})`,
    filter: fr.blur > 0 ? `blur(${fr.blur}px)` : "none",
  };
}

/** How long the preview runs: the clip's length, shortened for fast moves, but never under 1.2 seconds. */
export function previewSeconds(clipSeconds: number, path: PreviewPath): number {
  return Math.max(1.2, Math.min(clipSeconds, 15) * path.speed);
}
