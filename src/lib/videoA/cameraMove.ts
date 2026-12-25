/*
|--------------------------------------------------------------------------
| CAMERA MOVES (pure)
|--------------------------------------------------------------------------
|
| One table describes every move, and it feeds all three places that need it, so they always agree:
|   - the live preview in the browser (start/end zoom and position),
|   - the "simple move" render (an exact FFmpeg zoompan on the photo, free),
|   - the sentence added to the Runway prompt when the AI makes the scene (a request, not a guarantee).
| z = zoom (1 = whole picture). x / y = where the view sits in the room the zoom leaves: 0 = left/top, 0.5 = middle, 1 = right/bottom.
*/

export type CameraMove = "still" | "zoom-in" | "zoom-out" | "pan-right" | "pan-left" | "tilt-down" | "tilt-up";
export type SceneMode = "simple" | "ai";

type Def = { label: string; z0: number; z1: number; x0: number; x1: number; y0: number; y1: number; text: string };

export const MOVES: Record<CameraMove, Def> = {
  still: { label: "Hold still", z0: 1, z1: 1, x0: 0.5, x1: 0.5, y0: 0.5, y1: 0.5, text: "Locked-off camera, no movement." },
  "zoom-in": { label: "Zoom in", z0: 1, z1: 1.22, x0: 0.5, x1: 0.5, y0: 0.5, y1: 0.5, text: "Slow, smooth push-in toward the centre of the scene." },
  "zoom-out": { label: "Zoom out", z0: 1.22, z1: 1, x0: 0.5, x1: 0.5, y0: 0.5, y1: 0.5, text: "Slow, smooth pull-back revealing more of the scene." },
  "pan-right": { label: "Pan left to right", z0: 1.2, z1: 1.2, x0: 0, x1: 1, y0: 0.5, y1: 0.5, text: "Slow, smooth pan from left to right." },
  "pan-left": { label: "Pan right to left", z0: 1.2, z1: 1.2, x0: 1, x1: 0, y0: 0.5, y1: 0.5, text: "Slow, smooth pan from right to left." },
  "tilt-down": { label: "Tilt down", z0: 1.2, z1: 1.2, x0: 0.5, x1: 0.5, y0: 0, y1: 1, text: "Slow, smooth tilt from the top of the scene down to the bottom." },
  "tilt-up": { label: "Tilt up", z0: 1.2, z1: 1.2, x0: 0.5, x1: 0.5, y0: 1, y1: 0, text: "Slow, smooth tilt from the bottom of the scene up to the top." },
};

export const MOVE_IDS = Object.keys(MOVES) as CameraMove[];
export const isMove = (v: unknown): v is CameraMove => typeof v === "string" && v in MOVES;
export const isMode = (v: unknown): v is SceneMode => v === "simple" || v === "ai";

/** A varied default for scene i (the first scene opens with a push-in; the rest take turns). */
export function defaultMove(index: number, presenter: boolean): CameraMove {
  if (presenter) return index % 2 === 0 ? "zoom-in" : "still";
  const cycle: CameraMove[] = ["zoom-in", "pan-right", "zoom-out", "pan-left", "tilt-up", "tilt-down"];
  return cycle[index % cycle.length];
}

/** The sentence for the Runway prompt. */
export function moveText(m: CameraMove | undefined): string {
  return m && m in MOVES ? MOVES[m].text : MOVES.still.text;
}

const f = (n: number) => String(Math.round(n * 10000) / 10000);

/** The FFmpeg video filter for a simple move: the photo is enlarged first so the zoom stays sharp, then moved frame by frame. */
export function zoompanFilter(move: CameraMove, seconds: number, outW = 720, outH = 1280, fps = 30): string {
  const d = MOVES[move];
  const frames = Math.max(2, Math.round(seconds * fps));
  const t = `(on/${frames - 1})`; // 0..1 over the clip
  const z = `${f(d.z0)}+(${f(d.z1 - d.z0)})*${t}`;
  const px = `${f(d.x0)}+(${f(d.x1 - d.x0)})*${t}`;
  const py = `${f(d.y0)}+(${f(d.y1 - d.y0)})*${t}`;
  return [
    `scale=${outW * 2}:${outH * 2}:force_original_aspect_ratio=increase`,
    `crop=${outW * 2}:${outH * 2}`,
    `zoompan=z='${z}':x='(iw-iw/zoom)*(${px})':y='(ih-ih/zoom)*(${py})':d=${frames}:s=${outW}x${outH}:fps=${fps}`,
    "format=yuv420p",
  ].join(",");
}

/** CSS for the live preview: start and end transforms for a box with transform-origin top left. */
export function previewTransforms(move: CameraMove, boxW: number, boxH: number): { from: string; to: string } {
  const d = MOVES[move];
  const at = (z: number, x: number, y: number) => `translate(${f(-x * (z - 1) * boxW)}px, ${f(-y * (z - 1) * boxH)}px) scale(${f(z)})`;
  return { from: at(d.z0, d.x0, d.y0), to: at(d.z1, d.x1, d.y1) };
}
