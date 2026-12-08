/*
|--------------------------------------------------------------------------
| LISTING TRANSLATION (pure helpers, unit-tested)
|--------------------------------------------------------------------------
|
| Each listing's title, description and highlights are written in English. MIB asks OpenAI to
| translate them once into Bahasa Malaysia and Simplified Chinese and saves the result in the
| listing (title_ms, description_zh...), so the public site never calls OpenAI. The hash of the
| English that was translated is saved too, so MIB can tell when a listing's English has been
| edited since and the translation is out of date.
|
*/

export type Source = { title: string; description: string; highlights: string[] };
export type Piece = { title: string; description: string; highlights: string[] };
export type Translation = { ms: Piece; zh: Piece };

export type Row = {
  title?: string | null;
  description?: string | null;
  highlights?: string[] | null;
  title_ms?: string | null;
  title_zh?: string | null;
  description_ms?: string | null;
  description_zh?: string | null;
  highlights_ms?: string[] | null;
  highlights_zh?: string[] | null;
  translated_hash?: string | null;
};

export const LIMITS = { title: 300, description: 8000, highlight: 300, highlights: 20 } as const;

const text = (v: unknown): string => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim() : "");

/** The English that gets translated: cleaned, empty highlights dropped. */
export function sourceOf(row: Row): Source {
  const highlights = Array.isArray(row.highlights) ? row.highlights.map(text).filter(Boolean) : [];
  return { title: text(row.title), description: text(row.description), highlights };
}

export const hasContent = (s: Source): boolean => Boolean(s.title || s.description || s.highlights.length > 0);

/** A short fingerprint of the English (FNV-1a), to notice when it changes. */
export function sourceHash(s: Source): string {
  const str = JSON.stringify([s.title, s.description, s.highlights]);
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

export type TranslationState = "empty" | "none" | "partial" | "stale" | "done";

/** empty: nothing to translate. none: not translated. partial: a part is missing. stale: English edited since. done. */
export function translationState(row: Row): TranslationState {
  const src = sourceOf(row);
  if (!hasContent(src)) return "empty";
  const has = (title?: string | null, desc?: string | null, hl?: string[] | null) => ({
    title: text(title) !== "",
    desc: text(desc) !== "",
    hl: Array.isArray(hl) && hl.some((h) => text(h) !== ""),
  });
  const ms = has(row.title_ms, row.description_ms, row.highlights_ms);
  const zh = has(row.title_zh, row.description_zh, row.highlights_zh);
  const any = ms.title || ms.desc || ms.hl || zh.title || zh.desc || zh.hl;
  if (!any) return "none";
  const complete = (x: ReturnType<typeof has>) =>
    (!src.title || x.title) && (!src.description || x.desc) && (src.highlights.length === 0 || x.hl);
  if (!complete(ms) || !complete(zh)) return "partial";
  return row.translated_hash === sourceHash(src) ? "done" : "stale";
}

/** Needs (re)translating: never done, partly done, or the English changed. */
export const needsTranslation = (row: Row): boolean => {
  const s = translationState(row);
  return s === "none" || s === "partial" || s === "stale";
};

/* ------------------------------------------------------------------ OpenAI */

export const INSTRUCTIONS = `You translate Malaysian property listings from English.

Translate the title, description and highlights into BOTH:
- "ms": Bahasa Malaysia as written in Malaysia (not Indonesian). Use normal Malaysian property words (kilang, tanah, pegangan bebas, hak milik strata, dijual, disewa).
- "zh": Simplified Chinese as used in Malaysia (简体中文). Use Malaysian property terms (工厂, 永久地契, 出售, 出租, 土地).

Rules:
- Translate only what is given. Do NOT add, remove, soften or exaggerate any fact, number or claim.
- Keep numbers, prices (RM), sizes, phone numbers, links, emojis, bullet symbols and line breaks exactly as they are.
- Keep place names, road names, estate names and company names as written (Ipoh, Menglembu, Simpang Pulai), you may add nothing next to them.
- Keep the same tone and layout as the English (a Facebook-style listing stays Facebook-style).
- Keep "highlights" as an array with exactly the same number of items, in the same order.
- If a field is empty, return an empty string (or an empty array for highlights).
- Return ONLY JSON, with no explanation and no code fence, in this exact shape:
{"ms":{"title":"","description":"","highlights":[]},"zh":{"title":"","description":"","highlights":[]}}`;

export const buildInput = (s: Source): string => JSON.stringify({ title: s.title, description: s.description, highlights: s.highlights });

const HAN = /[㐀-鿿]/;
const LETTERS = /[A-Za-z]{3,}/;

function piece(raw: unknown, src: Source, lang: "ms" | "zh"): Piece | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const title = text(r.title);
  const description = text(r.description);
  const highlights = Array.isArray(r.highlights) ? r.highlights.map(text) : null;
  if (highlights === null) return null;

  if (title.length > LIMITS.title || description.length > LIMITS.description || highlights.length > LIMITS.highlights) return null;
  if (highlights.some((h) => h.length > LIMITS.highlight)) return null;

  // Nothing may go missing: a field that has English needs its translation, and highlights keep their count.
  if (src.title && !title) return null;
  if (src.description && !description) return null;
  if (highlights.length !== src.highlights.length || highlights.some((h) => !h)) return null;

  // Chinese must actually contain Chinese when the English has words.
  if (lang === "zh") {
    if (LETTERS.test(src.title) && !HAN.test(title)) return null;
    if (LETTERS.test(src.description) && !HAN.test(description)) return null;
  }
  return { title, description, highlights };
}

/** The model's reply as a checked Translation, or null when it is not usable. */
export function parseTranslation(raw: string, src: Source): Translation | null {
  const cleaned = String(raw ?? "").replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let json: unknown;
  try {
    json = JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!json || typeof json !== "object") return null;
  const j = json as Record<string, unknown>;
  const ms = piece(j.ms, src, "ms");
  const zh = piece(j.zh, src, "zh");
  return ms && zh ? { ms, zh } : null;
}

/** The columns to save. Empty text is saved as null so the site falls back to English cleanly. */
export function updateFor(t: Translation, src: Source, now = new Date()) {
  const orNull = (v: string) => (v ? v : null);
  const list = (a: string[]) => (a.length > 0 ? a : null);
  return {
    title_ms: orNull(t.ms.title),
    title_zh: orNull(t.zh.title),
    description_ms: orNull(t.ms.description),
    description_zh: orNull(t.zh.description),
    highlights_ms: list(t.ms.highlights),
    highlights_zh: list(t.zh.highlights),
    translated_at: now.toISOString(),
    translated_hash: sourceHash(src),
  };
}
