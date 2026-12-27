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

export type Move =
  | "walk-in" | "zoom-in" | "zoom-out" | "pan-right" | "pan-left" | "tilt-up" | "tilt-down"
  | "orbit-left" | "orbit-right" | "rise" | "push-fast" | "whip-pan" | "glide-past"
  | "zoom-in-out" | "sweep-right" | "sweep-left" | "still";
/** How much the camera moves. The wording is stronger, but every strength still says the room must not change. */
export type Strength = "subtle" | "normal" | "strong";
export const STRENGTHS: { id: Strength; label: string }[] = [
  { id: "subtle", label: "Subtle" },
  { id: "normal", label: "Normal" },
  { id: "strong", label: "Strong" },
];
export const isStrength = (v: unknown): v is Strength => v === "subtle" || v === "normal" || v === "strong";

type MoveDef = { label: string } & Record<Strength, string>;

export const MOVES: Record<Move, MoveDef> = {
  "walk-in": {
    label: "Walk in",
    subtle: "Slow, gentle forward glide into the room.",
    normal: "Smooth forward glide into the room, travelling a clear distance, as if walking in.",
    strong: "Fast, confident forward dolly: the camera starts at the doorway end of the photo and travels deep into the room, about 4 to 5 metres, passing close by furniture so the foreground slides past quickly and the far wall grows to fill the frame, with strong depth and parallax.",
  },
  "zoom-in": {
    label: "Zoom in",
    subtle: "Very slow, gentle push-in toward the centre of the scene.",
    normal: "Smooth push-in toward the centre, the scene growing clearly larger in the frame.",
    strong: "Strong, clearly visible push-in: it starts on the full view and ends about double the size, so the centre of the scene fills the frame and its details are close up, moving steadily from the first second to the last.",
  },
  "zoom-out": {
    label: "Zoom out",
    subtle: "Very slow, gentle pull-back revealing a little more of the scene.",
    normal: "Smooth pull-back, revealing clearly more of the scene.",
    strong: "Strong, clearly visible pull-back: it starts close on the centre of the scene and ends with the view about twice as wide, revealing the surroundings on every side, moving steadily from the first second to the last.",
  },
  "pan-right": {
    label: "Pan left to right",
    subtle: "Slow, gentle pan from left to right.",
    normal: "Smooth pan from left to right, sweeping across a clear part of the scene.",
    strong: "Wide, sweeping pan: it starts on the far left edge of the scene and sweeps steadily to the far right edge, so the view at the end shows a completely different part of the scene than at the start.",
  },
  "pan-left": {
    label: "Pan right to left",
    subtle: "Slow, gentle pan from right to left.",
    normal: "Smooth pan from right to left, sweeping across a clear part of the scene.",
    strong: "Wide, sweeping pan: it starts on the far right edge of the scene and sweeps steadily to the far left edge, so the view at the end shows a completely different part of the scene than at the start.",
  },
  "tilt-up": {
    label: "Tilt up",
    subtle: "Slow, gentle tilt from the bottom of the scene upward.",
    normal: "Smooth tilt from the bottom of the scene up toward the top, covering a clear part of the height.",
    strong: "Big, sweeping tilt: it starts looking at the ground or floor and tilts steadily all the way up to the top of the scene, so the first and last frames show completely different heights.",
  },
  "tilt-down": {
    label: "Tilt down",
    subtle: "Slow, gentle tilt from the top of the scene downward.",
    normal: "Smooth tilt from the top of the scene down toward the bottom, covering a clear part of the height.",
    strong: "Big, sweeping tilt: it starts looking at the very top of the scene and tilts steadily all the way down to the ground, so the first and last frames show completely different heights.",
  },
  "orbit-left": {
    label: "Orbit left",
    subtle: "The camera arcs very slightly to the left around the centre of the scene.",
    normal: "The camera arcs smoothly around the centre of the scene to the left, keeping it in the middle of the frame.",
    strong: "Wide orbit: the camera arcs about 45 degrees around the centre of the scene to the left, so the angle on the subject clearly changes from the first frame to the last and the background shifts with strong parallax, keeping the subject in the middle of the frame.",
  },
  "orbit-right": {
    label: "Orbit right",
    subtle: "The camera arcs very slightly to the right around the centre of the scene.",
    normal: "The camera arcs smoothly around the centre of the scene to the right, keeping it in the middle of the frame.",
    strong: "Wide orbit: the camera arcs about 45 degrees around the centre of the scene to the right, so the angle on the subject clearly changes from the first frame to the last and the background shifts with strong parallax, keeping the subject in the middle of the frame.",
  },
  rise: {
    label: "Pull back and rise",
    subtle: "The camera pulls back and rises slightly.",
    normal: "The camera pulls back and rises smoothly, revealing more of the scene from higher up.",
    strong: "The camera pulls far back and climbs high, like a crane or drone shot: it starts at eye level and ends several metres up, looking down, so the whole scene and its surroundings are revealed from above.",
  },
  "push-fast": {
    label: "Fast push-in",
    subtle: "Brisk push-in toward the centre of the scene.",
    normal: "Quick, energetic push-in toward the centre of the scene.",
    strong: "Very fast, dramatic push-in toward the centre of the scene: it starts on the full view and rushes in until the centre fills the frame, ending at roughly three times the starting size.",
  },
  "whip-pan": {
    label: "Whip pan",
    subtle: "Brisk pan to the right.",
    normal: "Quick whip pan to the right, with natural motion blur.",
    strong: "Very fast whip pan to the right across the whole scene, with strong motion blur, ending on the far right edge of the scene.",
  },
  "glide-past": {
    label: "Glide past",
    subtle: "The camera glides slowly and smoothly sideways, passing close by the foreground and revealing more of the room behind it.",
    normal: "The camera glides smoothly sideways past the foreground objects, like a gimbal walk, with the room behind it sliding into view.",
    strong: "A long, smooth sideways glide like a gimbal walk: the camera starts at the far left and slides about 3 metres to the right, passing close by the foreground objects so they sweep across the frame quickly, with strong parallax between the foreground and the room behind, revealing a much wider part of the room.",
  },
  "zoom-in-out": {
    label: "Zoom in, then out",
    subtle: "The camera pushes in slowly and slightly, then eases back out to the starting view, one smooth round trip.",
    normal: "One smooth round trip: the camera pushes steadily in toward the centre for the first half of the clip, then pulls steadily back out for the second half, ending on the same view it started with.",
    strong: "One big round trip: for the first half of the clip the camera pushes steadily in until the centre of the scene fills the frame, about double the starting size, then in the second half it pulls steadily all the way back out to exactly the starting view. Clearly visible motion the whole time, with no pause at the turning point.",
  },
  "sweep-right": {
    label: "Look left to right, then back",
    subtle: "The camera turns slowly and slightly from left to right, then turns back to the left to the starting view.",
    normal: "One smooth round trip: the camera pans from left to right for the first half of the clip, then pans back from right to left for the second half, ending on the view it started with.",
    strong: "One wide round trip: for the first half of the clip the camera pans steadily from the far left edge of the scene to the far right edge, then in the second half it pans steadily all the way back from right to left to the starting view. Clearly visible motion the whole time, with no pause at the turning point.",
  },
  "sweep-left": {
    label: "Look right to left, then back",
    subtle: "The camera turns slowly and slightly from right to left, then turns back to the right to the starting view.",
    normal: "One smooth round trip: the camera pans from right to left for the first half of the clip, then pans back from left to right for the second half, ending on the view it started with.",
    strong: "One wide round trip: for the first half of the clip the camera pans steadily from the far right edge of the scene to the far left edge, then in the second half it pans steadily all the way back from left to right to the starting view. Clearly visible motion the whole time, with no pause at the turning point.",
  },
  still: {
    label: "Hold still",
    subtle: "Locked-off camera with only very slight natural movement.",
    normal: "Locked-off camera with only very slight natural movement.",
    strong: "Locked-off camera with only very slight natural movement.",
  },
};
export const MOVE_IDS = Object.keys(MOVES) as Move[];
export const isMove = (v: unknown): v is Move => typeof v === "string" && v in MOVES;

const CYCLE: Move[] = ["walk-in", "pan-right", "zoom-in", "pan-left", "tilt-up", "zoom-out"];
/** A varied default move for the n-th chosen photo. */
export const defaultMove = (index: number): Move => CYCLE[index % CYCLE.length];

/**
 * The words sent to Runway. The room must not change: AI invents geometry when it is not told not to.
 * Only the camera moves; stronger strengths ask for a bigger move but keep the same rule.
 */
export function clipPrompt(move: Move, strength: Strength = "normal"): string {
  const rule = "Real estate walkthrough shot. Keep the room exactly as in the photo: do not add, remove, move or change any furniture, walls, doors, windows, buildings or fixtures. No people.";
  const tail = strength === "subtle" ? "Steady, natural light, no sudden changes." : strength === "normal" ? "Natural light, steady exposure." : "The camera is in constant, clearly visible motion from the very first frame to the last, with no pause at the start or end; the first and last frames look clearly different. Only the camera moves: every object keeps its exact shape and position. Natural light.";
  return `${rule} ${MOVES[move][strength]} ${tail}`;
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
