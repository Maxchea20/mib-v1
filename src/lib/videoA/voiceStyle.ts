/*
| VOICE LAB SETTINGS (pure). Which text-to-speech model reads the owner's cloned voice, in what style, how fast.
| Style tags such as [excited] are only added for the models that are meant to read them (eleven_v3 / eleven_v4*).
| Whether Runway passes those tags through for a cloned voice is NOT confirmed: the sample player exists so the owner can hear it.
*/

export const VOICE_MODELS = [
  { id: "eleven_multilingual_v2", label: "Standard (default)", tags: false },
  { id: "eleven_v3", label: "Expressive v3", tags: true },
  { id: "eleven_v4", label: "Expressive v4", tags: true },
  { id: "eleven_v4_turbo", label: "Fast v4", tags: true },
  { id: "fish_s2_1_pro", label: "Fish S2.1 Pro", tags: false },
] as const;
export type VoiceModelId = (typeof VOICE_MODELS)[number]["id"];

export const VOICE_STYLES = [
  { id: "calm", label: "Calm", tag: "" },
  { id: "energetic", label: "Energetic", tag: "[excited] " },
  { id: "warm", label: "Warm and friendly", tag: "[warm] " },
  { id: "confident", label: "Confident", tag: "[confident] " },
] as const;
export type VoiceStyleId = (typeof VOICE_STYLES)[number]["id"];

export type VoiceSettings = { model: VoiceModelId; style: VoiceStyleId; speed: number };
export const DEFAULT_VOICE: VoiceSettings = { model: "eleven_multilingual_v2", style: "calm", speed: 1 };

/** Keep only values we know; anything else falls back to the default. */
export function cleanVoice(v: unknown): VoiceSettings {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const model = VOICE_MODELS.find((m) => m.id === o.model)?.id ?? DEFAULT_VOICE.model;
  const style = VOICE_STYLES.find((s) => s.id === o.style)?.id ?? DEFAULT_VOICE.style;
  const n = Number(o.speed);
  const speed = Number.isFinite(n) ? Math.min(1.25, Math.max(0.9, Math.round(n * 100) / 100)) : 1;
  return { model, style, speed };
}

/** The text sent to the voice model: the line, with a style tag in front only for models that read tags. */
export function styledLine(line: string, v: VoiceSettings): string {
  const model = VOICE_MODELS.find((m) => m.id === v.model);
  const tag = model?.tags ? VOICE_STYLES.find((s) => s.id === v.style)?.tag ?? "" : "";
  return `${tag}${line}`.slice(0, 1000);
}
