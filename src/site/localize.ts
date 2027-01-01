import type { Lang } from "./i18n";
import type { PublicListing } from "./data";

/*
|--------------------------------------------------------------------------
| LISTING IN THE VISITOR'S LANGUAGE (pure functions, unit-tested)
|--------------------------------------------------------------------------
|
| Listing titles, descriptions and highlights are written once, in English. MIB translates them
| into Bahasa Malaysia and Simplified Chinese (Translations page) and saves the result next to the
| English. This picks the right language for a visitor, and falls back to English for anything
| that has no translation yet, so a page never shows a blank.
|
| The short fixed values on a listing (Freehold, Fully Furnished, North, Factory...) come from a
| fixed set of choices, so they are translated here with a word list: free, instant and always right.
|
*/

const clean = (v: string | null | undefined): string => (typeof v === "string" ? v.trim() : "");

/** The listing with title / description / highlights in `lang` where a translation exists. */
export function localizeListing<T extends PublicListing>(listing: T, lang: Lang): T {
  if (lang === "en") return listing;
  const title = clean(listing[`title_${lang}` as "title_ms"]);
  const description = clean(listing[`description_${lang}` as "description_ms"]);
  const rawHighlights = listing[`highlights_${lang}` as "highlights_ms"];
  const highlights = Array.isArray(rawHighlights) ? rawHighlights.map((h) => clean(h)).filter(Boolean) : [];
  return {
    ...listing,
    title: title || listing.title,
    description: description || listing.description,
    highlights: highlights.length > 0 ? highlights : listing.highlights,
    // The short English summary would show above a translated page; only use it as-is in English.
    headline: title || description ? null : listing.headline,
  };
}

/* ------------------------------------------------------------- fixed values */

type Pair = { ms: string; zh: string };

const key = (v: string) => v.replace(/_/g, " ").replace(/\s+/g, " ").trim().toLowerCase();

const VALUES: Record<string, Pair> = {
  // tenure
  "freehold": { ms: "Pegangan Bebas", zh: "永久地契" },
  "leasehold": { ms: "Pegangan Pajakan", zh: "租赁地契" },
  "malay reserve land": { ms: "Tanah Rizab Melayu", zh: "马来保留地" },
  "private lease scheme": { ms: "Skim Pajakan Persendirian", zh: "私人租赁计划" },
  // title type
  "strata": { ms: "Strata", zh: "分层地契" },
  "individual": { ms: "Individu", zh: "独立地契" },
  "master": { ms: "Hak Milik Induk", zh: "总地契" },
  "master title": { ms: "Hak Milik Induk", zh: "总地契" },
  // furnishing
  "fully furnished": { ms: "Berperabot penuh", zh: "家具齐全" },
  "partially furnished": { ms: "Berperabot separa", zh: "部分家具" },
  "unfurnished": { ms: "Tanpa perabot", zh: "无家具" },
  // facing
  "north": { ms: "Utara", zh: "北" },
  "north east": { ms: "Timur Laut", zh: "东北" },
  "east": { ms: "Timur", zh: "东" },
  "south east": { ms: "Tenggara", zh: "东南" },
  "south": { ms: "Selatan", zh: "南" },
  "south west": { ms: "Barat Daya", zh: "西南" },
  "west": { ms: "Barat", zh: "西" },
  "north west": { ms: "Barat Laut", zh: "西北" },
  // land type
  "agricultural": { ms: "Pertanian", zh: "农业" },
  "agricultural land": { ms: "Tanah pertanian", zh: "农业用地" },
  "agriculture land": { ms: "Tanah pertanian", zh: "农业用地" },
  "commercial": { ms: "Komersial", zh: "商业" },
  "commercial land": { ms: "Tanah komersial", zh: "商业用地" },
  "industrial": { ms: "Perindustrian", zh: "工业" },
  "industrial land": { ms: "Tanah perindustrian", zh: "工业用地" },
  "residential": { ms: "Kediaman", zh: "住宅" },
  "residential land": { ms: "Tanah kediaman", zh: "住宅用地" },
  "land": { ms: "Tanah", zh: "土地" },
  // residential types
  "bungalow": { ms: "Banglo", zh: "独立式洋房" },
  "bungalow land": { ms: "Tanah banglo", zh: "洋房地" },
  "bungalow / villa": { ms: "Banglo / Vila", zh: "洋房 / 别墅" },
  "cluster house": { ms: "Rumah kluster", zh: "群集式住宅" },
  "link bungalow": { ms: "Banglo berangkai", zh: "连体洋房" },
  "semi-detached house": { ms: "Rumah berkembar", zh: "半独立式住宅" },
  "semi detached house": { ms: "Rumah berkembar", zh: "半独立式住宅" },
  "twin villas": { ms: "Vila berkembar", zh: "双拼别墅" },
  "zero-lot bungalow": { ms: "Banglo zero-lot", zh: "零距离洋房" },
  "terrace house": { ms: "Rumah teres", zh: "排屋" },
  "terrace / link house": { ms: "Rumah teres / berangkai", zh: "排屋 / 连体屋" },
  "townhouse": { ms: "Rumah bandar", zh: "联排别墅" },
  "condominium": { ms: "Kondominium", zh: "共管公寓" },
  "apartment": { ms: "Pangsapuri", zh: "公寓" },
  "dual key": { ms: "Dual key", zh: "双钥匙单位" },
  "duplex": { ms: "Dupleks", zh: "复式单位" },
  "triplex": { ms: "Tripleks", zh: "三层复式单位" },
  "garden unit": { ms: "Unit taman", zh: "花园单位" },
  "ground floor unit": { ms: "Unit tingkat bawah", zh: "底层单位" },
  "loft": { ms: "Loft", zh: "阁楼单位" },
  "penthouse": { ms: "Penthouse", zh: "顶层复式" },
  "studio": { ms: "Studio", zh: "开放式单位" },
  "sofo": { ms: "SoFo", zh: "SoFo" },
  "soho": { ms: "SoHo", zh: "SoHo" },
  "sovo": { ms: "SoVo", zh: "SoVo" },
  // lot position
  "corner lot": { ms: "Lot sudut", zh: "转角单位" },
  "end lot": { ms: "Lot hujung", zh: "尽头单位" },
  "intermediate": { ms: "Lot tengah", zh: "中间单位" },
  // commercial
  "shop": { ms: "Kedai", zh: "店屋" },
  "office": { ms: "Pejabat", zh: "办公室" },
  "shop / office": { ms: "Kedai / Pejabat", zh: "店屋 / 办公室" },
  "retail office": { ms: "Pejabat runcit", zh: "零售办公室" },
  "retail space": { ms: "Ruang runcit", zh: "零售空间" },
  "hotel / resort": { ms: "Hotel / Resort", zh: "酒店 / 度假村" },
  "commercial bungalow": { ms: "Banglo komersial", zh: "商业洋房" },
  "commercial semi-d": { ms: "Semi-D komersial", zh: "商业半独立式" },
  // industrial
  "factory": { ms: "Kilang", zh: "工厂" },
  "warehouse": { ms: "Gudang", zh: "仓库" },
  "cluster factory": { ms: "Kilang kluster", zh: "群集式工厂" },
  "detached factory": { ms: "Kilang berasingan", zh: "独立式工厂" },
  "semi-d factory": { ms: "Kilang semi-D", zh: "半独立式工厂" },
  "terrace factory": { ms: "Kilang teres", zh: "排屋式工厂" },
  "light industrial": { ms: "Perindustrian ringan", zh: "轻工业" },
  "medium industrial": { ms: "Perindustrian sederhana", zh: "中型工业" },
  "heavy industrial": { ms: "Perindustrian berat", zh: "重工业" },
};

/** "2.5-storey Terraced House" -> ms/zh; null if it is not that pattern. */
function storey(value: string, lang: "ms" | "zh"): string | null {
  const m = /^(\d(?:\.5)?)\s*-?\s*storey\s+terrace[d]?\s+house$/i.exec(value.trim());
  if (!m) return null;
  return lang === "ms" ? `Rumah teres ${m[1]} tingkat` : `${m[1]}层排屋`;
}

/** One fixed value in the visitor's language. Anything not in the list is shown as written. */
export function valueText(raw: string | null | undefined, lang: Lang): string {
  const v = (raw ?? "").replace(/_/g, " ").replace(/\s+/g, " ").trim();
  if (!v || lang === "en") return v;
  const hit = VALUES[key(v)];
  if (hit) return hit[lang];
  return storey(v, lang) ?? v;
}

/** "Fully Furnished · Corner Lot" -> each part translated. */
export function valueListText(parts: (string | null | undefined)[], lang: Lang): string {
  return parts.map((p) => valueText(p, lang)).filter(Boolean).join(" · ");
}

/** The word for a unit of area ("sqft"). */
export const AREA_UNIT: Record<Lang, string> = { en: "sqft", ms: "kps", zh: "平方英尺" };
