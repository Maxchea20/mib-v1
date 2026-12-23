import type { Scene } from "./director";

/*
|--------------------------------------------------------------------------
| ONE SCENE AS A RUNWAY VIDEO (pure: the prompt, the length, the cost estimate)
|--------------------------------------------------------------------------
|
| One scene at a time, always starting from the real listing photo as the first frame. Nothing here talks to Runway.
|
*/

export const RATIO = "720:1280" as const;

/*
| Runway has two kinds of model:
|   veo3.1_fast  makes the video WITH the voice (the presenter speaks the line): 4, 6 or 8 seconds
|   gen4_turbo   makes motion only, no voice: 5 or 10 seconds
| A scene with a spoken line uses the first; a photo-only scene uses the second.
*/
export type RunwayPlan = { model: "veo3.1_fast" | "gen4_turbo"; duration: number; audio: boolean; credits: number };

/** Credits per second: an ESTIMATE from my own earlier tests (check Runway's price page and change it here). */
const CREDITS_PER_SECOND = { "veo3.1_fast": 15, gen4_turbo: 5 } as const;

export function planScene(s: Scene): RunwayPlan {
  if (s.line && s.avatar !== "none") {
    const duration = s.seconds <= 4 ? 4 : s.seconds <= 6 ? 6 : 8;
    return { model: "veo3.1_fast", duration, audio: true, credits: duration * CREDITS_PER_SECOND["veo3.1_fast"] };
  }
  const duration = s.seconds <= 5 ? 5 : 10;
  return { model: "gen4_turbo", duration, audio: false, credits: duration * CREDITS_PER_SECOND.gen4_turbo };
}

/** The prompt for one scene: the photo is the only background, nothing may be added, and the line is exact. */
export function scenePrompt(s: Scene, photoLabel: string): string {
  const lines: string[] = [];
  lines.push(`Vertical 9:16 video, ${planScene(s).duration} seconds. The attached image${photoLabel ? ` (${photoLabel})` : ""} is the real property and the first frame.`);
  lines.push(`Keep the property exactly as photographed. Do not add, remove, move or change any building, gate, car, tree, sign, person or text. Same colours and shapes. Camera stays still: no zoom, no pan, no cuts.`);
  if (s.avatar !== "none") {
    const side = s.avatar === "center" ? "in the centre of the frame" : `on the ${s.avatar} of the frame`;
    lines.push(`The man already standing ${side} in the image is the presenter. He stays exactly as he looks in the image, standing at the property, facing the camera, calm and natural.`);
    if (s.cue) lines.push(`Action: ${s.cue}. Slow, small hand movement only.`);
    if (s.line) lines.push(`He says clearly, at a relaxed pace, exactly this and nothing else: "${s.line}"`);
    lines.push(`Lips match the words. No subtitles and no background music.`);
  }
  return lines.join("\n").slice(0, 1000); // Runway allows 1000 characters
}

/** A scene can be made as a video when it is not the hook and has a real photo behind it. */
export function canMakeScene(s: Scene): boolean {
  return s.kind !== "hook" && s.photo !== null && s.seconds >= 2;
}

/** A talking scene needs "you on site" as its first frame: the presenter really standing in front of the property. */
export function needsOnSiteFrame(s: Scene): boolean {
  return s.avatar !== "none" && !!s.line;
}

/** Prompt for the picture of the presenter standing at the property (image 1 = the man, image 2 = the property). */
export function framePrompt(s: Scene, photoLabel: string): string {
  const where = s.avatar === "left" ? "on the left side of the frame" : s.avatar === "right" ? "on the right side of the frame" : "in the centre of the frame";
  return [
    `Make ONE realistic vertical 9:16 photograph, as if a cameraman filmed this man on location.`,
    `Image 1 is the man: keep his face, hair, glasses, build and clothes exactly as in image 1.`,
    `Image 2 is the property${photoLabel ? ` (${photoLabel})` : ""}: he is standing in front of THIS property, on the real ground at the front of it, ${where}, upper body and legs visible, facing the camera, relaxed.`,
    `He must look physically there: the same daylight, colour, shadows and perspective as image 2, feet on the ground, correct size for the building, a soft natural shadow, no glow, no cut-out edges, no green fringe.`,
    `Do not change the property: same building, gate, trees, cars, sky and signs as image 2. Do not add other people or text.`,
  ].join("\n");
}
