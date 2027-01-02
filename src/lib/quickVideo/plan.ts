import { placeOf, priceText, sizeWithUnit, typeLabel, zhPlace, type ShareListing } from "../shareKit";
import { BRAND } from "../../site/brand";
import { extraSeconds, type TextAnimId } from "./textStyles";

/*
|--------------------------------------------------------------------------
| QUICK VIDEO: the plan (pure functions, unit-tested)
|--------------------------------------------------------------------------
|
| Turns a listing and the chosen photos into a timeline of scenes with
| timings, camera moves and on-screen words, and builds the FFmpeg graph.
| The real photos are only shown whole, zoomed or drifted slowly: nothing
| is generated or invented, so the video always shows the property as it is.
|
| Layout (1080 x 1920, vertical):
|   y 140..200   brand
|   y 250..1150  the photo, shown whole on a blurred copy of itself
|   y 1200..1480 words (kept clear of the app buttons and caption area)
|
*/

export type VideoLang = "en" | "ms" | "zh";
export type Length = "auto" | "short";

export const WIDTH = 1080;
export const HEIGHT = 1920;
export const FPS = 24;
export const FADE_FRAMES = 12; // cross-fade between scenes: 0.5 s
export const MAX_PHOTOS = 12;
export const MAX_LABEL = 40;

export const LAYOUT = {
  boxW: 1080, // the photo fills the whole 9:16 screen
  boxH: 1920,
  centerY: 960, // the photo is centred here
  /** The word band at the bottom starts here (the picture of the band is this tall to the bottom edge). */
  bandTop: 1100,
  /** The brand band at the top. */
  topBandH: 320,
  /** Most a photo ever slides sideways from the centre, in pixels (so it travels twice this over its time on screen). */
  panMax: 300,
  headerTop: 140,
  textTop: 1200,
  /** The source photo is made this much bigger than shown, so zooming in stays sharp. */
  headroom: 1.3,
} as const;

/* ------------------------------------------------------------------ labels */

const ROOM_NAMES: Record<string, Record<VideoLang, string>> = {
  "Living Room": { en: "Living room", ms: "Ruang tamu", zh: "客厅" },
  Kitchen: { en: "Kitchen", ms: "Dapur", zh: "厨房" },
  "Master Bedroom": { en: "Master bedroom", ms: "Bilik tidur utama", zh: "主卧室" },
  "Bedroom 2": { en: "Bedroom 2", ms: "Bilik tidur 2", zh: "卧室 2" },
  "Bedroom 3": { en: "Bedroom 3", ms: "Bilik tidur 3", zh: "卧室 3" },
  Bathroom: { en: "Bathroom", ms: "Bilik air", zh: "浴室" },
  "Car Porch": { en: "Car porch", ms: "Porch kereta", zh: "车位" },
  Backyard: { en: "Backyard", ms: "Halaman belakang", zh: "后院" },
  Interior: { en: "Interior", ms: "Dalaman", zh: "室内" },
  "Office Area": { en: "Office area", ms: "Kawasan pejabat", zh: "办公区" },
  Toilet: { en: "Toilet", ms: "Tandas", zh: "洗手间" },
  Parking: { en: "Parking", ms: "Tempat letak kereta", zh: "停车场" },
  "Road Frontage": { en: "Road frontage", ms: "Hadapan jalan", zh: "临路面" },
  "Main Gate": { en: "Main gate", ms: "Pintu masuk utama", zh: "大门" },
  Office: { en: "Office", ms: "Pejabat", zh: "办公室" },
  Warehouse: { en: "Warehouse", ms: "Gudang", zh: "仓库" },
  "Production Area": { en: "Production area", ms: "Kawasan pengeluaran", zh: "生产区" },
  "Loading Bay": { en: "Loading bay", ms: "Ruang pemunggahan", zh: "装卸区" },
  "Electrical Room": { en: "Electrical room", ms: "Bilik elektrik", zh: "电房" },
  Compound: { en: "Compound", ms: "Kawasan kompaun", zh: "厂区" },
  "Road Access": { en: "Road access", ms: "Akses jalan", zh: "道路通道" },
  "Left Boundary": { en: "Left boundary", ms: "Sempadan kiri", zh: "左侧边界" },
  "Right Boundary": { en: "Right boundary", ms: "Sempadan kanan", zh: "右侧边界" },
  "Surrounding Area": { en: "Surrounding area", ms: "Kawasan sekeliling", zh: "周边环境" },
  "Drone View": { en: "Aerial view", ms: "Pandangan udara", zh: "航拍视角" },
};

/** The photo types that show the outside / cover of a property. */
const COVER_TYPES = ["Front House", "Shop Front", "Factory Front", "Front View"];

/** Default label for a photo, from its type in MIB (cover photos get none). */
export function defaultLabel(photoType: string | null | undefined, lang: VideoLang): string {
  const t = (photoType ?? "").trim();
  // "Photo 1", "Photo 2"... are photos imported from a post: no room name is known, so no label
  if (!t || COVER_TYPES.includes(t) || /^Photo \d+$/.test(t)) return "";
  return ROOM_NAMES[t]?.[lang] ?? t;
}

/** Tidy a label typed by the user: no control characters, at most MAX_LABEL characters. */
export function cleanLabel(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return Array.from(raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim()).slice(0, MAX_LABEL).join("");
}

/* ---------------------------------------------------------------- timeline */

export type SceneKind = "opening" | "hook" | "photo" | "facts" | "loan" | "end";
/** dx0/dx1 are -1, 0 or 1: where in the sideways slide the photo starts and ends (scaled to what the photo allows). */
export type Motion = { z0: number; z1: number; dx0: number; dx1: number };

export type Scene = {
  index: number;
  kind: SceneKind;
  /** Which chosen photo (0-based) the scene shows. The facts and end cards have none of their own. */
  photo: number | null;
  frames: number;
  seconds: number;
  /** Room label shown on a "photo" scene (empty = no label). */
  label: string;
  /** One real fact about the property shown under the label (a photo scene only). */
  info: PhotoInfo | null;
  motion: Motion | null;
};

/**
 * Slow, varied camera moves: a push in, a drift to the right, a pull out, a drift to the left.
 * Drifts zoom a little so a drifting photo never shows a gap at its edge.
 */
const MOTIONS: Motion[] = [
  { z0: 1.0, z1: 1.18, dx0: 0, dx1: 0 }, // zoom in
  { z0: 1.14, z1: 1.14, dx0: -1, dx1: 1 }, // pan left to right
  { z0: 1.18, z1: 1.0, dx0: 0, dx1: 0 }, // zoom out
  { z0: 1.14, z1: 1.14, dx0: 1, dx1: -1 }, // pan right to left
];

export function motionFor(photoIndex: number): Motion {
  if (photoIndex <= 0) return MOTIONS[0];
  return MOTIONS[photoIndex % 4];
}

/** Seconds each photo stays on screen: fewer photos get more time, many photos get less. */
export function secondsPerPhoto(photoCount: number, length: Length): number {
  const base = photoCount <= 4 ? 4.6 : photoCount <= 6 ? 4.2 : photoCount <= 9 ? 3.8 : 3.4;
  if (length === "auto") return base;
  return Math.max(2.0, Math.round(base * 0.72 * 10) / 10);
}

const frames = (seconds: number) => Math.round(seconds * FPS);

export type TimelineOptions = { length: Length; /** One fact per photo (index = photo number), from photoInfos(). */ infos?: (PhotoInfo | null)[]; facts: boolean; /** Add the financing card after the facts card (shown slowly, it has more to read). */ loan?: boolean; /** Open with a short, big "hook" line instead of the title card. */ hook?: boolean; /** How the hook's words come in: some need a little longer. */ anim?: TextAnimId };

export function buildTimeline(photoCount: number, labels: string[], o: TimelineOptions): Scene[] {
  const n = Math.max(1, Math.min(MAX_PHOTOS, Math.floor(photoCount)));
  const per = secondsPerPhoto(n, o.length);
  const short = o.length === "short";
  const infos = o.infos ?? [];
  const scenes: Omit<Scene, "index">[] = [];

  if (o.hook) scenes.push({ kind: "hook", photo: 0, frames: frames((short ? 2.0 : 2.6) + extraSeconds(o.anim ?? "none")), seconds: 0, label: "", info: null, motion: motionFor(0) });
  else scenes.push({ kind: "opening", photo: 0, frames: frames(per + 0.4), seconds: 0, label: "", info: null, motion: motionFor(0) });
  for (let i = 1; i < n; i++) {
    scenes.push({ kind: "photo", photo: i, frames: frames(per), seconds: 0, label: cleanLabel(labels[i]), info: infos[i] ?? null, motion: motionFor(i) });
  }
  // The property comes first; the cards (facts, then financing) sit at the back, just before the closing card.
  if (o.facts) scenes.push({ kind: "facts", photo: null, frames: frames(short ? 2.8 : 3.4), seconds: 0, label: "", info: null, motion: null });
  if (o.loan) scenes.push({ kind: "loan", photo: null, frames: frames(short ? 4.4 : 5.4), seconds: 0, label: "", info: null, motion: null });
  scenes.push({ kind: "end", photo: null, frames: frames(short ? 2.4 : 3.0), seconds: 0, label: "", info: null, motion: null });

  return scenes.map((s, index) => ({ ...s, index, seconds: s.frames / FPS }));
}

export function totalFrames(scenes: Scene[]): number {
  if (scenes.length === 0) return 0;
  return scenes.reduce((a, s) => a + s.frames, 0) - FADE_FRAMES * (scenes.length - 1);
}

export function totalSeconds(scenes: Scene[]): number {
  return Math.round((totalFrames(scenes) / FPS) * 10) / 10;
}

/** When each cross-fade starts, in seconds, for scenes joined one after another. */
export function fadeOffsets(scenes: Scene[]): number[] {
  const out: number[] = [];
  let acc = 0;
  for (let i = 0; i < scenes.length - 1; i++) {
    acc += scenes[i].frames;
    out.push((acc - (i + 1) * FADE_FRAMES) / FPS);
  }
  return out;
}

/* ------------------------------------------------------------ ffmpeg graph */

/** The hook's words as their own moving layer (see textStyles.ts). Without one they are part of the word band. */
export type TextLayer = {
  anim: Exclude<TextAnimId, "none">;
  /** FFmpeg input: one picture, or for the typewriter a run of pictures. */
  input: number;
  /** The typewriter's number of pictures. */
  count?: number;
  /** The light behind the words (glow only). */
  halo?: number;
  top: number;
  w: number;
  h: number;
};

export type SceneInput = {
  text?: TextLayer | null;
  /** Inputs holding the see-through brand band and word band laid over a moving photo. */
  top?: number | null;
  bottom?: number | null;
  /** Index of the FFmpeg input holding the scene's background picture. */
  bg: number;
  /** Index of the input holding the moving photo (photo scenes only). */
  fg: number | null;
  /** Width the photo is shown at when not zoomed, in pixels (even). */
  baseW: number;
};

const num = (n: number) => String(Math.round(n * 1000) / 1000);

/** How big the words are at time t: a quick overshoot for "pop", a slow breath for "pulse". */
const POP = "if(lt(t,0.25),0.4+2.88*t,if(lt(t,0.42),1.12-0.12*(t-0.25)/0.17,1))";
const PULSE = "1+0.05*sin(2*PI*t/1.2)";

function textFilters(x: TextLayer, frames: number, from: string, to: string, rep: (frames: number) => string): string[] {
  const at = (y: string | number) => `overlay=x='(W-w)/2':y='${y}':eval=frame:format=yuv420${to}`;
  if (x.anim === "type") {
    const hold = Math.max(0, frames - (x.count ?? 1));
    return [`[${x.input}:v]format=yuva420p,tpad=stop_mode=clone:stop=${hold},setpts=N/(${FPS}*TB),settb=1/${FPS}[k]`, `${from}[k]${at(x.top)}`];
  }
  const still = `[${x.input}:v]format=yuva420p,${rep(frames)}`;
  if (x.anim === "slide") {
    return [`${still},fade=t=in:st=0:d=0.3:alpha=1[k]`, `${from}[k]${at(`${x.top}+180*pow(1-min(t/0.5,1),3)`)}`];
  }
  if (x.anim === "glow") {
    // one slow breath of light (1.5 s), repeated
    const beat = Math.round(1.5 * FPS);
    const half = num(beat / FPS / 2);
    return [
      `[${x.halo}:v]format=yuva420p,${rep(beat)},fade=t=in:st=0:d=${half}:alpha=1,fade=t=out:st=${half}:d=${half}:alpha=1,loop=loop=-1:size=${beat},trim=end_frame=${frames},setpts=N/(${FPS}*TB),settb=1/${FPS}[h]`,
      `${from}[h]overlay=0:${x.top}:format=yuv420[hk]`,
      `${still}[k]`,
      `[hk][k]${at(x.top)}`,
    ];
  }
  const size = x.anim === "pop" ? POP : PULSE;
  return [
    `${still},scale=w='2*trunc(${x.w}*(${size})/2)':h='2*trunc(${x.h}*(${size})/2)':eval=frame:flags=bilinear[k]`,
    `${from}[k]${at(`${x.top + x.h / 2}-h/2`)}`,
  ];
}

/**
 * One FFmpeg graph for the whole video. Each picture is decoded and converted ONCE, then
 * repeated for the length of its scene (the slow part used to be decoding it again for every frame).
 */
export function buildFilterGraph(scenes: Scene[], inputs: SceneInput[]): string {
  const f: string[] = [];
  const tb = `settb=1/${FPS}`;
  const rep = (frames: number) => `loop=loop=${frames - 1}:size=1,setpts=N/(${FPS}*TB),${tb}`;

  scenes.forEach((s, i) => {
    const inp = inputs[i];
    const d = s.frames / FPS;
    f.push(`[${inp.bg}:v]format=yuv420p,setsar=1,${rep(s.frames)}[b${i}]`);
    if (s.motion && inp.fg !== null) {
      const m = s.motion;
      let { z0, z1 } = m;
      if (m.dx0 !== m.dx1) {
        // a pan needs spare width: tall photos are zoomed in a little more so they have room to slide
        const z = Math.min(1.3, Math.max(z0, (WIDTH + 2 * LAYOUT.panMax) / inp.baseW));
        z0 = z1 = z;
      }
      const zmin = Math.min(z0, z1);
      const amp = Math.max(0, Math.min(LAYOUT.panMax, Math.floor((inp.baseW * zmin - WIDTH) / 2) - 2));
      const x0 = m.dx0 * amp;
      const x1 = m.dx1 * amp;
      f.push(
        `[${inp.fg}:v]format=yuv420p,${rep(s.frames)},` +
          `scale=w='2*trunc(${inp.baseW}*(${num(z0)}+${num(z1 - z0)}*t/${num(d)})/2)':h=-2:eval=frame:flags=bilinear[f${i}]`
      );
      let last = `[m${i}]`;
      f.push(
        `[b${i}][f${i}]overlay=x='(W-w)/2+${num(x0)}+${num(x1 - x0)}*t/${num(d)}':y='${LAYOUT.centerY}-h/2':eval=frame,format=yuv420p${last}`
      );
      if (inp.top != null) {
        f.push(`[${inp.top}:v]format=yuva420p,${rep(s.frames)}[t${i}]`);
        f.push(`${last}[t${i}]overlay=0:0:format=yuv420${`[n${i}]`}`);
        last = `[n${i}]`;
      }
      if (inp.bottom != null) {
        f.push(`[${inp.bottom}:v]format=yuva420p,${rep(s.frames)}[u${i}]`);
        f.push(`${last}[u${i}]overlay=0:${LAYOUT.bandTop}:format=yuv420[o${i}]`);
        last = `[o${i}]`;
      }
      if (inp.text) {
        f.push(...textFilters(inp.text, s.frames, last, `[w${i}]`, rep));
        last = `[w${i}]`;
      }
      f.push(`${last}fps=${FPS},${tb}[s${i}]`);
    } else {
      f.push(`[b${i}]fps=${FPS},${tb}[s${i}]`);
    }
  });

  const offsets = fadeOffsets(scenes);
  let prev = "[s0]";
  offsets.forEach((off, i) => {
    const out = i === offsets.length - 1 ? "[v]" : `[x${i}]`;
    f.push(`${prev}[s${i + 1}]xfade=transition=fade:duration=${num(FADE_FRAMES / FPS)}:offset=${num(off)}${out}`);
    prev = out;
  });
  if (offsets.length === 0) f.push("[s0]null[v]");
  return f.join(";");
}

/** FFmpeg encoder settings: fast enough for the server, and small files (about 1 MB per 8 seconds). */
export const ENCODER_ARGS = [
  "-c:v", "libx264",
  "-preset", "superfast",
  "-crf", "26",
  "-profile:v", "high",
  "-x264-params", "ref=1:subme=1:trellis=0:weightp=0:mbtree=0:aq-mode=0",
  "-pix_fmt", "yuv420p",
  "-r", String(FPS),
  "-an",
  "-movflags", "+faststart",
] as const;

/* --------------------------------------------------------------------- hook */

export type HookStyle = "off" | "price" | "question" | "benefit";
export const HOOK_STYLES: HookStyle[] = ["off", "price", "question", "benefit"];
export const MAX_HOOK = 60;
export const MAX_HOOK_ZH = 30;

/** Tidy a hook line: one line of plain text, not too long (Chinese characters are wider). */
export function cleanHook(v: unknown, lang: VideoLang): string {
  const t = typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim() : "";
  return Array.from(t).slice(0, lang === "zh" ? MAX_HOOK_ZH : MAX_HOOK).join("").trim();
}

/**
 * A short line to stop the scroll, written only from facts that are really in the listing.
 * Falls back to the question style when the chosen style has nothing true to say (for example, no price).
 */
export function hookCopy(l: Listing, lang: VideoLang, style: HookStyle, showPrice: boolean): string {
  if (style === "off") return "";
  const rent = l.purpose === "For Rent";
  const type = typeLabel(l, lang).split(" / ")[0].trim();
  const lower = lang === "en" ? type.toLowerCase() : type;
  const city = (l.city || l.area || "").trim();
  const beds = l.bedrooms ?? 0;
  const price = showPrice ? priceText(l, lang) : "";
  const freehold = (l.tenure ?? "").toLowerCase() === "freehold";
  const bedWord = lang === "en" ? `${beds}-bed ` : lang === "ms" ? `${beds} bilik ` : `${beds}房`;
  const homeEn = `${beds > 0 ? bedWord : ""}${lower}`;
  const land = l.category === "Land";
  const biz = l.category === "Commercial" || l.category === "Industrial";

  let out = "";
  if (style === "price" && price && city) {
    out =
      lang === "zh" ? `${city} ${beds > 0 ? bedWord : ""}${type}，${price}？` :
      lang === "ms" ? `${price} untuk ${beds > 0 ? `${lower} ${beds} bilik` : lower} di ${city}?` :
      `${price} for a ${homeEn} in ${city}?`;
  } else if (style === "benefit" && city && (freehold || beds > 0 || sizeWithUnit(l.built_up))) {
    const size = sizeWithUnit(l.built_up) || sizeWithUnit(l.land_size);
    out =
      lang === "zh" ? `${city} ${freehold ? "永久地契" : ""}${type}${beds > 0 ? `，${beds}房` : size ? `，${size}` : ""}` :
      lang === "ms" ? `${freehold ? "Pegangan bebas: " : ""}${type} di ${city}${beds > 0 ? `, ${beds} bilik` : size ? `, ${size}` : ""}` :
      `${freehold ? "Freehold " : ""}${lower} in ${city}${beds > 0 ? `, ${beds} bedrooms` : size ? `, ${size}` : ""}`;
    if (lang === "en") out = out.charAt(0).toUpperCase() + out.slice(1);
  }
  if (!out) {
    // question style (also the fallback)
    if (!city) out = lang === "zh" ? `在找${type}？` : lang === "ms" ? `Cari ${lower}?` : `Looking for a ${lower}?`;
    else if (lang === "zh") out = rent ? `在${city}找${type}出租？` : `在${city}找${type}？`;
    else if (lang === "ms") out = rent ? `Cari ${lower} untuk disewa di ${city}?` : `Cari ${lower} di ${city}?`;
    else if (land || biz) out = rent ? `Looking for ${lower} space to rent in ${city}?` : `Looking for ${lower} in ${city}?`;
    else out = rent ? `Looking for a ${homeEn} to rent in ${city}?` : `Looking for a ${homeEn} in ${city}?`;
  }
  return cleanHook(out, lang);
}

/* -------------------------------------------------------------------- words */

export type OpeningCopy = { tag: string; title: string; sub: string };
export type EndCopy = { heading: string; whatsapp: string; ren: string; site: string };
export type FactRow = { label: string; value: string; big?: boolean };
export type FactsCopy = { heading: string; rows: FactRow[] };

type Listing = ShareListing & { headline?: string | null };

const placeFor = (l: Listing, lang: VideoLang) => (lang === "zh" ? placeOf(l).split(", ").map(zhPlace).join("，") : placeOf(l));

/** Words for the first scene, from the listing's own details. */
export function openingCopy(l: Listing, lang: VideoLang, showPrice: boolean): OpeningCopy {
  const rent = l.purpose === "For Rent";
  const tag = lang === "zh" ? (rent ? "出租" : "出售") : lang === "ms" ? (rent ? "DISEWA" : "DIJUAL") : rent ? "FOR RENT" : "FOR SALE";
  const raw = (l.title || l.headline || "").replace(/\s+/g, " ").trim();
  const title = Array.from(raw || typeLabel(l, lang)).slice(0, 48).join("");
  const sub = [showPrice ? priceText(l, lang) : "", placeFor(l, lang)].filter(Boolean).join(lang === "zh" ? "  ｜  " : "  ·  ");
  return { tag, title, sub };
}

export function endCopy(lang: VideoLang): EndCopy {
  return {
    heading: lang === "zh" ? "有意了解？联系 Max" : lang === "ms" ? "Berminat? Mesej Max" : "Interested? Message Max",
    whatsapp: `WhatsApp ${BRAND.whatsappDisplay}`,
    ren: BRAND.renNumber
      ? lang === "zh" ? `注册房地产经纪 · REN ${BRAND.renNumber}` : lang === "ms" ? `Ejen Harta Tanah Berdaftar · REN ${BRAND.renNumber}` : `Registered Estate Negotiator · REN ${BRAND.renNumber}`
      : "",
    site: BRAND.siteUrl.replace(/^https?:\/\//, ""),
  };
}

const TENURE: Record<string, Record<VideoLang, string>> = {
  freehold: { en: "Freehold", ms: "Pegangan bebas", zh: "永久地契" },
  leasehold: { en: "Leasehold", ms: "Pajakan", zh: "租赁地契" },
};

/** The "at a glance" card: only facts that exist; the price only when it is allowed to show. */
export function factsCopy(l: Listing, lang: VideoLang, showPrice: boolean): FactsCopy {
  const L = {
    heading: { en: "At a glance", ms: "Ringkasan", zh: "房产概览" }[lang],
    price: { en: "Price", ms: "Harga", zh: "价格" }[lang],
    size: { en: "Size", ms: "Saiz", zh: "面积" }[lang],
    rooms: { en: "Rooms", ms: "Bilik", zh: "房间" }[lang],
    tenure: { en: "Tenure", ms: "Pegangan", zh: "地契" }[lang],
    place: { en: "Location", ms: "Lokasi", zh: "地点" }[lang],
  };
  const rows: FactRow[] = [];

  const price = showPrice ? priceText(l, lang) : "";
  if (price) rows.push({ label: L.price, value: price, big: true });

  const size = l.category === "Land" ? sizeWithUnit(l.land_size) : sizeWithUnit(l.built_up) || sizeWithUnit(l.land_size);
  if (size) rows.push({ label: L.size, value: size });

  const beds = l.bedrooms ?? 0;
  const baths = l.bathrooms ?? 0;
  if (beds > 0) {
    const value =
      lang === "zh" ? `${beds} 房${baths > 0 ? ` · ${baths} 卫` : ""}` :
      lang === "ms" ? `${beds} bilik${baths > 0 ? ` · ${baths} bilik air` : ""}` :
      `${beds} bed${baths > 0 ? ` · ${baths} bath` : ""}`;
    rows.push({ label: L.rooms, value });
  }

  const tenureRaw = (l.tenure ?? "").replace(/_/g, " ").trim();
  if (tenureRaw) {
    const known = TENURE[tenureRaw.toLowerCase()];
    rows.push({ label: L.tenure, value: known ? known[lang] : tenureRaw.charAt(0).toUpperCase() + tenureRaw.slice(1) });
  }

  const place = placeFor(l, lang);
  if (place) rows.push({ label: L.place, value: place });

  return { heading: L.heading, rows: rows.slice(0, 5) };
}

export type PhotoInfo = { label: string; value: string };

/**
 * One real fact per photo, so each picture tells the viewer something instead of only naming the room.
 * The facts are taken in turn from what the listing really has (size, rooms, tenure, place, price) and start again
 * if there are more photos than facts. Photo 0 is the opening scene, which already shows the title, price and place.
 */
export function photoInfos(l: Listing, lang: VideoLang, showPrice: boolean, photoCount: number): (PhotoInfo | null)[] {
  const W = {
    built: { en: "Built-up", ms: "Binaan", zh: "建筑面积" }[lang],
    land: { en: "Land", ms: "Tanah", zh: "土地面积" }[lang],
    size: { en: "Size", ms: "Saiz", zh: "面积" }[lang],
    beds: { en: "Bedrooms", ms: "Bilik tidur", zh: "卧室" }[lang],
    baths: { en: "Bathrooms", ms: "Bilik air", zh: "卫浴" }[lang],
    tenure: { en: "Tenure", ms: "Pegangan", zh: "地契" }[lang],
    place: { en: "Location", ms: "Lokasi", zh: "地点" }[lang],
    price: { en: "Price", ms: "Harga", zh: "价格" }[lang],
    type: { en: "Type", ms: "Jenis", zh: "类型" }[lang],
  };
  const pool: PhotoInfo[] = [];
  const built = sizeWithUnit(l.built_up);
  const land = sizeWithUnit(l.land_size);
  if (l.category === "Land") {
    if (land) pool.push({ label: W.land, value: land });
  } else {
    if (built) pool.push({ label: W.built, value: built });
    if (land && land !== built) pool.push({ label: W.land, value: land });
  }
  if ((l.bedrooms ?? 0) > 0) pool.push({ label: W.beds, value: String(l.bedrooms) });
  if ((l.bathrooms ?? 0) > 0) pool.push({ label: W.baths, value: String(l.bathrooms) });
  const tenureRaw = (l.tenure ?? "").replace(/_/g, " ").trim();
  if (tenureRaw) {
    const known = TENURE[tenureRaw.toLowerCase()];
    pool.push({ label: W.tenure, value: known ? known[lang] : tenureRaw.charAt(0).toUpperCase() + tenureRaw.slice(1) });
  }
  const place = placeFor(l, lang);
  if (place) pool.push({ label: W.place, value: place });
  const price = showPrice ? priceText(l, lang) : "";
  if (price) pool.push({ label: W.price, value: price });
  const type = typeLabel(l, lang).split(" / ")[0].trim();
  if (type) pool.push({ label: W.type, value: type });

  return Array.from({ length: photoCount }, (_, i) => (i === 0 || pool.length === 0 ? null : pool[(i - 1) % pool.length]));
}

/** A facts card is worth showing only when it has at least two facts. */
export const hasFacts = (c: FactsCopy) => c.rows.length >= 2;
