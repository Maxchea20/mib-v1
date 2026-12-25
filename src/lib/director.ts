import { isMode, isMove, type CameraMove, type SceneMode } from "./videoA/cameraMove";
import { CONTACT, priceHeadline } from "./hookPoster";

/*
|--------------------------------------------------------------------------
| DIRECTOR SHEET (pure: the rules, the checks, and the prompts for the video tool)
|--------------------------------------------------------------------------
|
| The AI writes the script and decides the scenes. Everything that makes AI video fail is controlled
| here instead of left to the video tool:
|   - scenes are short (a talking scene is at most 8 seconds), so one bad scene is redone alone;
|   - every line is short enough to say, so the mouth is not rushed;
|   - the property is ALWAYS the real photo, never generated, and a "lock" sentence says so;
|   - a number is only allowed if it is in the listing, so the AI cannot invent a price or size.
|
*/

export type Lang = "en" | "zh" | "ms";
export type SceneKind = "hook" | "avatar" | "photo" | "end";
export type AvatarSide = "none" | "left" | "right" | "center";

export type Scene = {
  n: number;
  seconds: number;
  kind: SceneKind;
  /** 1-based number of the listing photo shown behind the scene, or null (hook poster / topic background). */
  photo: number | null;
  avatar: AvatarSide;
  /** What the presenter does: where to look, what to point at. */
  cue: string;
  /** The exact spoken line (empty for the hook and photo scenes). */
  line: string;
  /** Short words on the screen. */
  onScreen: string;
  /** Why this scene is in the video (Video A storyboard). */
  purpose?: string;
  /** Camera angle and movement, in plain words (Video A storyboard). */
  camera?: string;
  /** Camera move picked in Studio (see videoA/cameraMove). */
  move?: CameraMove;
  /** "simple" = exact move on the picture, free; "ai" = Runway animates it. */
  mode?: SceneMode;
};

export type Sheet = { title: string; scenes: Scene[] };

export const LENGTHS = [30, 45, 60] as const;
export const MAX_TALK_SECONDS = 8;
export const MAX_HOOK_SECONDS = 3;

export const LANGS: { id: Lang; label: string }[] = [
  { id: "en", label: "English" },
  { id: "zh", label: "中文" },
  { id: "ms", label: "Bahasa Malaysia" },
];

/** How many words (or Chinese characters) a person can say clearly in one second. */
const RATE: Record<Lang, number> = { en: 2.4, ms: 2.4, zh: 4 };

export function spokenUnits(line: string, lang: Lang): number {
  const t = String(line ?? "").trim();
  if (!t) return 0;
  if (lang === "zh") return Array.from(t.replace(/[\s\p{P}]/gu, "")).length;
  return t.split(/\s+/).filter(Boolean).length;
}

export function maxUnits(seconds: number, lang: Lang): number {
  return Math.floor(seconds * RATE[lang]);
}

/* ------------------------------------------------------------------ facts */

const clean = (v: unknown, max = 200) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** The only facts the AI may use for a listing, as plain lines. */
export function factsFor(listing: unknown): string[] {
  const l = (listing ?? {}) as Record<string, unknown>;
  const out: string[] = [];
  const add = (label: string, v: unknown, max = 200) => {
    const s = clean(v, max);
    if (s) out.push(`${label}: ${s}`);
  };
  add("Title", l.title);
  add("Headline", l.headline);
  add("Category", l.category);
  add("For", l.purpose);
  add("Type", l.property_sub_type || l.property_type);
  add("Area", l.area);
  add("City", l.city);
  const price = Number(String(l.price ?? "").replace(/[^\d.]/g, ""));
  if (Number.isFinite(price) && price > 0) out.push(`Price: RM ${Math.round(price).toLocaleString("en-MY")}`);
  add("Built-up", l.built_up);
  add("Land size", l.land_size);
  add("Bedrooms", l.bedrooms);
  add("Bathrooms", l.bathrooms);
  add("Tenure", l.tenure);
  add("Furnishing", l.furnishing);
  add("Facing", l.facing);
  add("Highlights", l.highlights, 400);
  add("Description", l.description, 700);
  return out;
}

/* ------------------------------------------------------------ number guard */

const numbersIn = (text: string): string[] =>
  (String(text).match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, "").replace(/\.0+$/, ""));

/** Every number that may appear in the script: the ones in the facts, the price as a short headline, the phone. */
export function allowedNumbers(facts: string[], listing?: unknown): Set<string> {
  const set = new Set<string>();
  for (const f of facts) for (const n of numbersIn(f)) set.add(n);
  for (const n of numbersIn(CONTACT.phone)) set.add(n);
  set.add("016");
  set.add("5210993");
  const price = Number(String((listing as Record<string, unknown> | undefined)?.price ?? "").replace(/[^\d.]/g, ""));
  if (Number.isFinite(price) && price > 0) for (const n of numbersIn(priceHeadline(price))) set.add(n);
  return set;
}

/** Numbers in the script that are not in the listing. */
export function inventedNumbers(sheet: Sheet, allowed: Set<string>): string[] {
  const bad = new Set<string>();
  for (const s of sheet.scenes) for (const n of [...numbersIn(s.line), ...numbersIn(s.onScreen)]) if (!allowed.has(n)) bad.add(n);
  return [...bad];
}

/* -------------------------------------------------------------- validation */

export function validateSheet(sheet: Sheet, opts: { lang: Lang; seconds: number; photoCount: number; allowed?: Set<string>; noHook?: boolean }): string[] {
  const errs: string[] = [];
  const sc = sheet.scenes;
  if (!Array.isArray(sc) || sc.length < 3) return ["Needs at least 3 scenes."];
  const total = sc.reduce((a, s) => a + s.seconds, 0);
  if (Math.abs(total - opts.seconds) > 3) errs.push(`Total ${total}s is not close to ${opts.seconds}s.`);
  if (opts.noHook) {
    if (sc.some((x) => x.kind === "hook")) errs.push("There is no hook-poster scene in Video A: every scene is a real clip.");
  } else if (sc[0].kind !== "hook" || sc[0].seconds > MAX_HOOK_SECONDS || sc[0].line) errs.push("Scene 1 must be the hook poster, at most 3 seconds, with no spoken line.");
  if (sc[sc.length - 1].kind !== "end") errs.push("The last scene must be the closing call to action.");
  sc.forEach((s, i) => {
    if (s.n !== i + 1) errs.push(`Scene numbers must run 1, 2, 3 (scene ${i + 1}).`);
    if (s.seconds < 2) errs.push(`Scene ${s.n} is shorter than 2 seconds.`);
    if ((s.kind === "avatar" || s.kind === "end") && s.seconds > MAX_TALK_SECONDS) errs.push(`Scene ${s.n} is a talking scene longer than ${MAX_TALK_SECONDS}s.`);
    if (s.kind === "avatar" || s.kind === "end") {
      if (!s.line) errs.push(`Scene ${s.n} has no spoken line.`);
      if (spokenUnits(s.line, opts.lang) > maxUnits(s.seconds, opts.lang)) errs.push(`Scene ${s.n}: the line is too long to say in ${s.seconds}s.`);
      if (s.avatar === "none") errs.push(`Scene ${s.n}: a talking scene needs the presenter on screen.`);
    }
    if (opts.photoCount > 0 && s.kind !== "hook" && s.photo === null) errs.push(`Scene ${s.n} needs one of the listing photos behind it.`);
    if (s.photo !== null && (!Number.isInteger(s.photo) || s.photo < 1 || s.photo > Math.max(opts.photoCount, 0))) errs.push(`Scene ${s.n}: photo ${s.photo} does not exist.`);
  });
  if (opts.allowed) {
    const bad = inventedNumbers(sheet, opts.allowed);
    if (bad.length) errs.push(`These numbers are not in the listing: ${bad.join(", ")}.`);
  }
  return errs;
}

/** Turns whatever the AI returned into a Sheet, or null when it is not usable at all. */
export function parseSheet(raw: string): Sheet | null {
  const text = String(raw ?? "").trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  let data: unknown;
  try { data = JSON.parse(text); } catch { return null; }
  const d = data as { title?: unknown; scenes?: unknown };
  if (!d || !Array.isArray(d.scenes)) return null;
  const kinds: SceneKind[] = ["hook", "avatar", "photo", "end"];
  const sides: AvatarSide[] = ["none", "left", "right", "center"];
  const scenes: Scene[] = d.scenes.map((x, i) => {
    const s = (x ?? {}) as Record<string, unknown>;
    const photo = s.photo === null || s.photo === undefined || s.photo === "" ? null : Number(s.photo);
    return {
      n: Number(s.n) || i + 1,
      seconds: Math.round(Number(s.seconds) || 0),
      kind: kinds.includes(s.kind as SceneKind) ? (s.kind as SceneKind) : "photo",
      photo: photo !== null && Number.isFinite(photo) ? photo : null,
      avatar: sides.includes(s.avatar as AvatarSide) ? (s.avatar as AvatarSide) : "none",
      cue: clean(s.cue, 200),
      line: clean(s.line, 300),
      onScreen: clean(s.onScreen, 60),
      purpose: clean(s.purpose, 120),
      camera: clean(s.camera, 120),
      ...(isMove(s.move) ? { move: s.move } : {}),
      ...(isMode(s.mode) ? { mode: s.mode } : {}),
    };
  });
  return { title: clean(d.title, 80), scenes };
}

/* ----------------------------------------------------------------- prompts */

const SIDE_TEXT: Record<AvatarSide, string> = { none: "no presenter", left: "on the left", right: "on the right", center: "in the centre" };

/** Text for an avatar tool that lets you upload a background (HeyGen style). The background is never generated. */
export function avatarToolText(s: Scene, photoLabel: string): string {
  const lines = [`SCENE ${s.n} · ${s.seconds} seconds`];
  lines.push(`Background: ${s.kind === "hook" ? "the hook poster image, full screen" : s.photo ? `upload photo ${s.photo}${photoLabel ? ` (${photoLabel})` : ""} as the background` : "plain topic background"}`);
  if (s.avatar !== "none") lines.push(`Presenter: ${SIDE_TEXT[s.avatar]}, front-facing, upper body`);
  if (s.cue) lines.push(`Gesture: ${s.cue}`);
  if (s.line) lines.push(`Script: ${s.line}`);
  if (s.onScreen) lines.push(`Words on screen: ${s.onScreen}`);
  return lines.join("\n");
}

/**
 * Prompt for a one-shot generator such as Google Flow. The first frame is the real photo, and everything that went
 * wrong before is forbidden in plain words.
 */
export function flowPrompt(s: Scene, photoLabel: string): string {
  const lines: string[] = [];
  lines.push(`Duration ${s.seconds} seconds, vertical 9:16.`);
  lines.push(`Use the attached image${s.photo ? ` (listing photo ${s.photo}${photoLabel ? `, ${photoLabel}` : ""})` : ""} as the first frame and the ONLY background.`);
  lines.push(`LOCK: do not add, remove, move, resize or change any building, gate, car, tree, sign, person or text in the photo. Keep colours and shapes exactly as photographed. No camera move, no zoom, no cuts.`);
  if (s.avatar !== "none") {
    lines.push(`Presenter: the attached reference person, ${SIDE_TEXT[s.avatar]}, front-facing, upper body, calm and natural.`);
    if (s.cue) lines.push(`Action: ${s.cue}. Keep hand movement slow and small.`);
    if (s.line) lines.push(`He says clearly, at a relaxed pace, exactly this and nothing more: "${s.line}"`);
    lines.push(`Lips must match the words. No extra words, no background music, no subtitles.`);
  }
  return lines.join("\n");
}

/** The whole sheet as plain text to paste anywhere. */
export function sheetText(sheet: Sheet, photoLabels: string[]): string {
  const out = [sheet.title, ""];
  for (const s of sheet.scenes) {
    out.push(avatarToolText(s, s.photo ? photoLabels[s.photo - 1] ?? "" : ""), "");
  }
  return out.join("\n").trim();
}
