import type { Scene } from "./director";

/*
|--------------------------------------------------------------------------
| ONE SCENE AS AN OPENAI VIDEO (pure: the prompt, the length, the cost estimate)
|--------------------------------------------------------------------------
|
| One scene at a time, always starting from the real listing photo as the first frame. Nothing here talks to OpenAI.
|
*/

export const VIDEO_SIZE = "720x1280" as const;

/** OpenAI only makes 4, 8 or 12 second clips: round the scene up to the next one. */
export function clipSeconds(seconds: number): "4" | "8" | "12" {
  return seconds <= 4 ? "4" : seconds <= 8 ? "8" : "12";
}

/** US dollars per second, an ESTIMATE from memory: check OpenAI's price list and update here. */
const USD_PER_SECOND: Record<string, number> = { "sora-2": 0.1, "sora-2-pro": 0.3 };

export function estimateUsd(model: string, seconds: number): number {
  const rate = USD_PER_SECOND[model] ?? 0.3;
  return Math.round(rate * Number(clipSeconds(seconds)) * 100) / 100;
}

/** The prompt for one scene: the photo is the only background, nothing may be added, and the line is exact. */
export function scenePrompt(s: Scene, photoLabel: string): string {
  const lines: string[] = [];
  lines.push(`Vertical 9:16 video, ${clipSeconds(s.seconds)} seconds. The attached image${photoLabel ? ` (${photoLabel})` : ""} is the real property and the first frame.`);
  lines.push(`Keep the property exactly as photographed. Do not add, remove, move or change any building, gate, car, tree, sign, person or text. Same colours and shapes. Camera stays still: no zoom, no pan, no cuts.`);
  if (s.avatar !== "none") {
    const side = s.avatar === "center" ? "in the centre of the frame" : `on the ${s.avatar} of the frame`;
    lines.push(`A friendly man in a black polo shirt and glasses stands ${side} in front of the property, upper body, facing the camera, calm and natural.`);
    if (s.cue) lines.push(`Action: ${s.cue}. Slow, small hand movement only.`);
    if (s.line) lines.push(`He says clearly, at a relaxed pace, exactly this and nothing else: "${s.line}"`);
    lines.push(`Lips match the words. No subtitles and no background music.`);
  }
  return lines.join("\n");
}

/** A scene can be made as a video when it is not the hook and has a real photo behind it. */
export function canMakeScene(s: Scene): boolean {
  return s.kind !== "hook" && s.photo !== null && s.seconds >= 2;
}
