/*
|--------------------------------------------------------------------------
| WALKTHROUGH: models, camera moves and joining (pure, unit-tested)
|--------------------------------------------------------------------------
|
| A walkthrough turns each chosen listing photo into a short camera-move clip with Runway's
| image-to-video, then joins the clips. The owner chooses the model, so the price of every clip
| is shown before anything is spent. Prices are credits per second, as listed on the Runway
| account (silent clips). The room must stay as photographed, so every prompt says so.
*/

export type ModelId = "gen4_turbo" | "kling3.0_standard" | "veo3.1_fast" | "hailuo3_lite";

type ModelDef = {
  id: ModelId;
  label: string;
  perSecond: number;
  note: string;
  min: number;
  max: number;
  /** Only these lengths are allowed (Veo). */
  only?: number[];
};

export const MODELS: ModelDef[] = [
  { id: "gen4_turbo", label: "Gen-4 Turbo", perSecond: 5, note: "Fast and cheap. A good first choice.", min: 2, max: 10 },
  { id: "hailuo3_lite", label: "Hailuo 3 Lite", perSecond: 4, note: "Cheapest. Quality not tested yet.", min: 4, max: 15 },
  { id: "kling3.0_standard", label: "Kling 3.0 Standard", perSecond: 9, note: "Often the smoothest camera moves.", min: 3, max: 15 },
  { id: "veo3.1_fast", label: "Veo 3.1 Fast", perSecond: 10, note: "Realistic light. Lengths of 4, 6 or 8 seconds only.", min: 4, max: 8, only: [4, 6, 8] },
];

export const isModel = (v: unknown): v is ModelId => typeof v === "string" && MODELS.some((m) => m.id === v);
export const modelDef = (id: ModelId): ModelDef => MODELS.find((m) => m.id === id)!;

/** The nearest length the model accepts (whole seconds). */
export function snapSeconds(id: ModelId, wanted: number): number {
  const m = modelDef(id);
  const s = Math.round(Number.isFinite(wanted) ? wanted : 4);
  if (m.only) return m.only.reduce((best, v) => (Math.abs(v - s) < Math.abs(best - s) ? v : best), m.only[0]);
  return Math.max(m.min, Math.min(m.max, s));
}

export const creditsFor = (id: ModelId, seconds: number): number => Math.ceil(modelDef(id).perSecond * snapSeconds(id, seconds));

/** The JSON sent to Runway's image_to_video for each model (silent: audio is never asked for). */
export function clipBody(id: ModelId, promptImage: string, promptText: string, seconds: number): Record<string, unknown> {
  const duration = snapSeconds(id, seconds);
  switch (id) {
    case "gen4_turbo":
      return { model: id, promptImage, promptText, ratio: "720:1280", duration };
    case "kling3.0_standard":
    case "veo3.1_fast":
      return { model: id, promptImage, promptText, ratio: "720:1280", duration, audio: false };
    case "hailuo3_lite":
      return { model: id, promptImage, promptText, ratio: "9:16", resolution: "768p", duration };
  }
}

/* ------------------------------------------------------------------ camera moves */

export type Move = "walk-in" | "zoom-in" | "zoom-out" | "pan-right" | "pan-left" | "tilt-up" | "tilt-down" | "still";

export const MOVES: Record<Move, { label: string; text: string }> = {
  "walk-in": { label: "Walk in", text: "Slow, smooth forward glide into the room, as if walking in." },
  "zoom-in": { label: "Zoom in", text: "Slow, smooth push-in toward the centre of the scene." },
  "zoom-out": { label: "Zoom out", text: "Slow, smooth pull-back revealing more of the room." },
  "pan-right": { label: "Pan left to right", text: "Slow, smooth pan from left to right." },
  "pan-left": { label: "Pan right to left", text: "Slow, smooth pan from right to left." },
  "tilt-up": { label: "Tilt up", text: "Slow, smooth tilt from the bottom of the scene up to the top." },
  "tilt-down": { label: "Tilt down", text: "Slow, smooth tilt from the top of the scene down to the bottom." },
  still: { label: "Hold still", text: "Locked-off camera with only very slight natural movement." },
};
export const MOVE_IDS = Object.keys(MOVES) as Move[];
export const isMove = (v: unknown): v is Move => typeof v === "string" && v in MOVES;

const CYCLE: Move[] = ["walk-in", "pan-right", "zoom-in", "pan-left", "tilt-up", "zoom-out"];
/** A varied default move for the n-th chosen photo. */
export const defaultMove = (index: number): Move => CYCLE[index % CYCLE.length];

/** The words sent to Runway. The room must not change: AI invents geometry when it is not told not to. */
export function clipPrompt(move: Move): string {
  return `Real estate walkthrough shot. Keep the room exactly as in the photo: do not add, remove, move or change any furniture, walls, doors, windows or fixtures. No people. ${MOVES[move].text} Steady, natural light, no sudden changes.`;
}

/* ------------------------------------------------------------------ joining */

export type JoinStyle = "cut" | "fade";
export const OUT_W = 720;
export const OUT_H = 1280;
export const FADE_SECONDS = 0.3;
export type JoinClip = { path: string; seconds: number };

/** FFmpeg arguments that join the clips in order into one silent 720x1280 video (pure, so they are testable). */
export function joinArgs(clips: JoinClip[], style: JoinStyle, outPath: string): string[] {
  const args: string[] = [];
  for (const c of clips) args.push("-i", c.path);
  const parts: string[] = clips.map((c, i) => `[${i}:v]trim=duration=${c.seconds.toFixed(2)},setpts=PTS-STARTPTS,scale=${OUT_W}:${OUT_H}:force_original_aspect_ratio=increase,crop=${OUT_W}:${OUT_H},fps=30,setsar=1,format=yuv420p[v${i}]`);
  if (clips.length === 1) parts.push("[v0]null[v]");
  else if (style === "cut") parts.push(`${clips.map((_, i) => `[v${i}]`).join("")}concat=n=${clips.length}:v=1:a=0[v]`);
  else {
    let acc = 0;
    let prev = "[v0]";
    for (let i = 1; i < clips.length; i++) {
      acc += clips[i - 1].seconds - FADE_SECONDS;
      const out = i === clips.length - 1 ? "[v]" : `[x${i}]`;
      parts.push(`${prev}[v${i}]xfade=transition=fade:duration=${FADE_SECONDS}:offset=${acc.toFixed(2)}${out}`);
      prev = out;
    }
  }
  args.push("-filter_complex", parts.join(";"), "-map", "[v]", "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-movflags", "+faststart", outPath);
  return args;
}

/** Total length of the joined video. */
export function joinedSeconds(clips: { seconds: number }[], style: JoinStyle): number {
  const sum = clips.reduce((a, c) => a + c.seconds, 0);
  return Math.round((style === "fade" ? sum - FADE_SECONDS * Math.max(0, clips.length - 1) : sum) * 10) / 10;
}
