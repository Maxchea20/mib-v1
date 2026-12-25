import type { Scene } from "./director";
import { moveText } from "./videoA/cameraMove";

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
/** A scene as saved on the job. voiceover = the owner's cloned voice is laid over the video, so the presenter must NOT speak on camera. */
export type SceneSpec = Scene & { voiceover?: boolean };

export type RunwayPlan = { model: "veo3.1_fast" | "gen4_turbo" | "simple"; duration: number; audio: boolean; credits: number };

/** Credits per second: an ESTIMATE from my own earlier tests (check Runway's price page and change it here). */
const CREDITS_PER_SECOND = { "veo3.1_fast": 15, gen4_turbo: 5 } as const;

export function planScene(s: SceneSpec): RunwayPlan {
  // Simple move: made here with FFmpeg from the picture, silent, free, any whole number of seconds from 2 to 10.
  if (s.mode === "simple") {
    const duration = Math.max(2, Math.min(10, Math.round(s.seconds) || 4));
    return { model: "simple", duration, audio: false, credits: 0 };
  }
  if (s.line && s.avatar !== "none") {
    const duration = s.seconds <= 4 ? 4 : s.seconds <= 6 ? 6 : 8;
    return { model: "veo3.1_fast", duration, audio: !s.voiceover, credits: duration * CREDITS_PER_SECOND["veo3.1_fast"] };
  }
  const duration = s.seconds <= 5 ? 5 : 10;
  return { model: "gen4_turbo", duration, audio: false, credits: duration * CREDITS_PER_SECOND.gen4_turbo };
}

/** The prompt for one scene: the photo is the only background, nothing may be added, and the line is exact. */
export function scenePrompt(s: SceneSpec, photoLabel: string): string {
  const lines: string[] = [];
  lines.push(`Vertical 9:16 video, ${planScene(s).duration} seconds. The attached image${photoLabel ? ` (${photoLabel})` : ""} is the real property and the first frame.`);
  lines.push(`Keep the property exactly as photographed. Do not add, remove, move or change any building, gate, car, tree, sign, person or text. Same colours and shapes. No cuts.`);
  if (s.avatar === "none") lines.push(`Camera: ${s.move ? moveText(s.move) : `${s.camera || "slow, gentle push-in"}. Smooth and steady.`}`);
  else if (s.move && s.move !== "still") lines.push(`Camera: ${moveText(s.move)} Keep it very gentle so his face and body do not distort.`);
  else lines.push(s.voiceover ? `Camera stays still.` : `Camera stays still while he speaks.`);
  if (s.avatar !== "none") {
    const side = s.avatar === "center" ? "in the centre of the frame" : `on the ${s.avatar} of the frame`;
    lines.push(`The man already standing ${side} in the image is the presenter. He stays exactly as he looks in the image, standing at the property, facing the camera, calm and natural.`);
    if (s.cue) lines.push(`Action: ${s.cue}. Slow, small hand movement only.`);
    if (s.voiceover) {
      lines.push(`He does not speak: mouth closed or relaxed with a soft natural smile, no lip movement, no talking. Natural small gestures and a slight turn of the head only.`);
      lines.push(`No sound, no subtitles and no background music.`);
    } else {
      if (s.line) lines.push(`He says clearly, at a relaxed pace, exactly this and nothing else: "${s.line}"`);
      lines.push(`Lips match the words. No subtitles and no background music.`);
    }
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

/** Prompt for the picture of the presenter standing at the property (first images = the man, last image = the property). */
export function framePrompt(s: Scene, photoLabel: string, presenterPhotos = 1): string {
  const where = s.avatar === "left" ? "on the left side of the frame" : s.avatar === "right" ? "on the right side of the frame" : "in the centre of the frame";
  const man = presenterPhotos > 1 ? `The first ${presenterPhotos} images are the same man from different angles: keep his face, hair, skin tone, glasses, build and clothes exactly as in them. Do not make a different person. Do not beautify or redesign his face.` : `Image 1 is the man: keep his face, hair, skin tone, glasses, build and clothes exactly as in image 1. Do not make a different person. Do not beautify or redesign his face.`;
  return [
    `Make ONE realistic vertical 9:16 photograph, as if a cameraman filmed this man on location.`,
    man,
    `The LAST image is the property${photoLabel ? ` (${photoLabel})` : ""}: he is standing in THIS place, ${where}, on the real ground, upper body and legs visible, facing the camera, relaxed. Do not let him block the main feature of the property.`,
    `He must look physically there: the same light, colour, shadows and perspective as the last image, feet on the ground, correct size for the room or building, a soft natural shadow, no glow, no cut-out edges, no green fringe.`,
    `Do not change the property: same building, rooms, furniture, gate, trees, cars, sky and signs as the last image. Do not add other people or text.`,
  ].join("\n");
}
