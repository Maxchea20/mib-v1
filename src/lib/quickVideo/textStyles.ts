/*
|--------------------------------------------------------------------------
| QUICK VIDEO: text styles and animations (pure, unit-tested)
|--------------------------------------------------------------------------
|
| Our own looks for the hook line and the price. The video (overlays.tsx) and the preview in
| the CRM (TextStylePicker.tsx) both read this list, so they stay alike.
| Sizes are in "em": a part of the letter size.
|
*/

export type TextStyleId = "classic" | "white" | "yellow" | "sticker" | "boxYellow" | "boxPurple" | "gold" | "neon";
export type TextAnimId = "none" | "pop" | "slide" | "type" | "pulse" | "glow";

export type TextStyle = {
  id: TextStyleId;
  name: string;
  fill: string;
  /** Painted inside the letters instead of the plain colour. */
  gradient?: string;
  /** Edge around the letters: its colour and its width outside the letter. */
  edge?: { color: string; em: number };
  /** Soft colour around the letters, one blur size (in em) per layer; "drop" moves it down. */
  halo?: { color: string; em: number[]; drop?: number };
  /** A solid box behind the words. */
  box?: string;
  /** The colour of the light for the Glow animation. */
  light: string;
};

export const TEXT_STYLES: TextStyle[] = [
  { id: "classic", name: "Classic", fill: "#F4EFE4", light: "#D4AF37" },
  { id: "white", name: "White", fill: "#FFFFFF", edge: { color: "#000000", em: 0.09 }, light: "#FFFFFF" },
  { id: "yellow", name: "Yellow", fill: "#FFE11A", edge: { color: "#000000", em: 0.09 }, light: "#FFE11A" },
  { id: "sticker", name: "Sticker", fill: "#E5161D", edge: { color: "#FFFFFF", em: 0.085 }, halo: { color: "#000000", em: [0.1], drop: 0.06 }, light: "#FF5A5F" },
  { id: "boxYellow", name: "Yellow box", fill: "#111111", box: "#FFD400", light: "#FFD400" },
  { id: "boxPurple", name: "Purple box", fill: "#FFFFFF", box: "#7A12FF", light: "#A45CFF" },
  { id: "gold", name: "Gold", fill: "#F2C230", gradient: "linear-gradient(180deg, #FFF9D6 0%, #FFD95A 45%, #E8A51E 62%, #FFEFAE 100%)", edge: { color: "#2B1900", em: 0.08 }, light: "#FFC83D" },
  { id: "neon", name: "Neon", fill: "#FFFFFF", edge: { color: "#FF1F8F", em: 0.045 }, halo: { color: "#FF1F8F", em: [0.1, 0.3] }, light: "#FF1F8F" },
];

export const TEXT_ANIMS: { id: TextAnimId; name: string }[] = [
  { id: "none", name: "None" },
  { id: "pop", name: "Pop in" },
  { id: "slide", name: "Slide up" },
  { id: "type", name: "Typewriter" },
  { id: "pulse", name: "Pulse" },
  { id: "glow", name: "Glow" },
];

export const styleOf = (id: unknown): TextStyle => TEXT_STYLES.find((s) => s.id === id) ?? TEXT_STYLES[0];
export const animOf = (id: unknown): TextAnimId => TEXT_ANIMS.find((a) => a.id === id)?.id ?? "none";

/* ------------------------------------------------ where the lines break, and how big */

/** The room a styled hook has in the video, in pixels. */
export const HOOK_ROOM = { w: 860, h: 400 };
const LINE = 1.2;
const MAX_SIZE = 128;
const MAX_LINES = 4;

/** About how wide a letter is, in em (a little generous, so a line never runs out of room). */
function widthOf(text: string): number {
  let w = 0;
  for (const c of text) {
    if (/[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFF60]/.test(c)) w += 1;
    else if (/[iljI1.,:;'’!|()\s]/.test(c)) w += 0.34;
    else if (/[mwMW@%&]/.test(c)) w += 0.95;
    else if (/[A-Z]/.test(c)) w += 0.74;
    else if (/[\x20-\x7E]/.test(c)) w += 0.63;
    else w += 1;
  }
  return w;
}

/** The pieces a line may be broken between: words, or single Chinese characters (numbers and punctuation stay attached). */
function piecesOf(text: string): string[] {
  return text.match(/[\u2E80-\u2FFF\u3040-\u9FFF\uF900-\uFAFF][，。！？、：；）》」”]*\s*|[^\s\u2E80-\u2FFF\u3040-\u9FFF\uF900-\uFAFF]+\s*/g) ?? [text];
}

/** The fullest way to show these words in the room: even lines, as big as they fit. */
export function fitHook(text: string): { lines: string[]; size: number } {
  const pieces = piecesOf(text.trim());
  // "RM 1,200,000" is never split
  for (let i = pieces.length - 2; i >= 0; i--) if (/^RM\s*$/i.test(pieces[i])) pieces.splice(i, 2, pieces[i] + pieces[i + 1]);

  let best = { lines: [text.trim()], size: 0 };
  for (let n = 1; n <= Math.min(MAX_LINES, pieces.length); n++) {
    // the narrowest line width that still gives n lines
    let lo = 0, hi = widthOf(text) + 1;
    const wrap = (max: number): string[] | null => {
      const lines: string[] = [];
      let cur = "";
      for (const p of pieces) {
        if (widthOf(p.trim()) > max) return null;
        if (cur && widthOf((cur + p).trim()) > max) { lines.push(cur.trim()); cur = p; }
        else cur += p;
      }
      lines.push(cur.trim());
      return lines.length <= n ? lines : null;
    };
    for (let i = 0; i < 20; i++) { const mid = (lo + hi) / 2; if (wrap(mid)) hi = mid; else lo = mid; }
    const lines = wrap(hi)!;
    const size = Math.floor(Math.min(MAX_SIZE, HOOK_ROOM.w / Math.max(...lines.map(widthOf)), HOOK_ROOM.h / (lines.length * LINE)));
    if (size > best.size) best = { lines, size };
  }
  return best;
}

/** Extra seconds the hook stays when its words need time to appear. */
export const extraSeconds = (anim: TextAnimId): number => (anim === "type" ? 0.8 : anim === "none" ? 0 : 0.3);

/** How many frames the typewriter needs: about one letter per frame, never rushed and never over 1.2 seconds. */
export const typeFrames = (text: string): number => Math.max(12, Math.min(29, Math.round(Array.from(text).length * 1.1)));
