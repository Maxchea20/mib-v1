import { BRAND } from "./brand";
import type { PublicListing } from "./data";
import { formatPrice, landSizeText, sizeText } from "./format";
import type { Lang } from "./i18n";
import { valueText } from "./localize";

/*
|--------------------------------------------------------------------------
| WHAT GOOGLE SHOWS FOR A LISTING (pure functions, unit-tested)
|--------------------------------------------------------------------------
|
| Title: what people type, "Semi-Detached House for Sale in Lapangan Perdana, Ipoh".
|   English          the listing's own title, tidied (it has the names people search, like Canning Garden)
|   Malay, Chinese   made from the listing's facts, so it is never an English title on a translated page
|
| Description: price, rooms, sizes, tenure, and who to WhatsApp. Only facts saved on the listing.
|
| The title shown on the page itself is not changed by this.
|
*/

const BRAND_FITS = 60;
const TITLE_MAX = 80;
const DESCRIPTION_MAX: Record<Lang, number> = { en: 160, ms: 160, zh: 100 };

const tidy = (v: string | null | undefined) => (v ?? "").replace(/_/g, " ").replace(/\s+/g, " ").trim();
const has = (text: string, word: string) => text.toLowerCase().includes(word.toLowerCase());

const PROPERTY_WORD =
  /house|terrace|semi|bungalow|villa|cluster|townhouse|condo|apartment|unit|shop|office|factor|warehouse|property|land|corner|storey|bedroom/i;
const SALE_OR_RENT = /\bfor (?:sale|rent)\b/i;

/** "FREEHOLD SEMI-D FOR SALE" -> "Freehold Semi-D for Sale". Text that is not all capitals is left alone. */
function calm(text: string): string {
  if (/[a-z]/.test(text)) return text;
  return text
    .toLowerCase()
    .replace(/(^|[\s\-/(|])([a-z])/g, (_, before, letter) => before + letter.toUpperCase())
    .replace(/(\d-)Storey/g, "$1Storey")
    .replace(/ (For|With|And|In|Of|Off) /g, (word) => word.toLowerCase());
}

const isRent = (l: PublicListing) => /rent/i.test(l.purpose ?? "");

/** The saved place, without repeats: "Bercham, Ipoh". */
function savedPlace(l: PublicListing): string {
  const area = tidy(l.area).replace(/\s*\(.*?\)/g, "");
  const city = tidy(l.city);
  const parts = area ? [area] : [];
  if (city && !area.toLowerCase().endsWith(city.toLowerCase())) parts.push(city);
  return withState(parts.join(", "), l);
}

/** Adds Ipoh or the state when the place does not say where it is. */
function withState(place: string, l: PublicListing): string {
  if (/\b(ipoh|perak|selangor)\b/i.test(place)) return place;
  const add = tidy(l.city).toLowerCase() === "ipoh" ? "Ipoh" : tidy(l.state);
  return [place, add].filter(Boolean).join(", ");
}

/** Splits a listing's own title into what it is and where it is. */
function splitTitle(raw: string): { what: string; where: string } | null {
  const title = tidy(raw);
  const bars = title.split(/\s*\|\s*/).filter(Boolean).map(calm);

  if (bars.length === 2) {
    const [a, b] = bars;
    // "Canning Garden | Freehold Bungalow"
    if (PROPERTY_WORD.test(b) && !/\s@\s/.test(a)) return { what: b, where: a };
    return null;
  }
  if (bars.length > 2) return null;

  const at = /^(.*?)\s*(?:@|\s[–—]\s|\bat\b)\s*(.+)$/i.exec(bars[0] ?? "");
  if (at && at[1]) return { what: at[1], where: at[2] };

  const comma = /^(.*?),\s*(.+)$/.exec(bars[0] ?? "");
  if (comma && PROPERTY_WORD.test(comma[1])) return { what: comma[1], where: comma[2] };
  return null;
}

const spaced = (place: string) => place.replace(/\s*,\s*/g, ", ").replace(/[\s,]+$/, "");
const lowerFor = (text: string) => text.replace(/\bfor (sale|rent)\b/gi, (_, w) => `for ${w[0].toUpperCase()}${w.slice(1).toLowerCase()}`);

/** What kind of property, in the visitor's language. Empty when it was not saved. */
function kindOf(l: PublicListing, lang: Lang): string {
  if (l.category === "Land") {
    const type = tidy(l.land_type);
    if (!type) return { en: "Land", ms: "Tanah", zh: "土地" }[lang];
    const shown = valueText(type, lang);
    if (lang === "en") return has(shown, "land") ? shown : `${shown} Land`;
    if (lang === "ms") return has(shown, "tanah") ? shown : `Tanah ${shown.toLowerCase()}`;
    return /地/.test(shown) ? shown : `${shown}用地`;
  }
  const type = tidy(l.property_sub_type) || tidy(l.property_type);
  if (!type || type === l.category) return "";
  return valueText(type, lang);
}

const ZH_PLACE: Record<string, string> = { ipoh: "怡保", perak: "霹雳", selangor: "雪兰莪", taiping: "太平", menglembu: "万里望" };

function placeIn(l: PublicListing, lang: Lang): string {
  const place = savedPlace(l);
  if (lang !== "zh") return place;
  // Chinese puts the bigger place first: 怡保 Taman Canning
  return place.split(", ").reverse().map((p) => ZH_PLACE[p.toLowerCase()] ?? p).join(" ");
}

/** The title of the page in Google, without the business name. */
export function listingSeoTitle(l: PublicListing, lang: Lang): string {
  const kind = kindOf(l, lang);

  if (lang !== "en") {
    const place = placeIn(l, lang);
    if (!kind || !place) return tidy(l[`title_${lang}`] || l.title) || BRAND.name;
    const price = formatPrice(l, lang);
    const write = (where: string) => lang === "ms"
      ? `${kind} untuk ${isRent(l) ? "disewa" : "dijual"} di ${where}`
      : `${where} ${kind}${isRent(l) ? "出租" : "出售"}`;
    if (!price) return write(place);
    // The price tells apart several listings in one area, so the state makes room for it.
    const short = lang === "ms" ? place.replace(/^(.+, .+), [^,]+$/, "$1") : place;
    const priced = [place, short].map((where) => `${write(where)} | ${price}`).find((text) => text.length <= TITLE_MAX);
    return priced ?? write(place);
  }

  const deal = isRent(l) ? "for Rent" : "for Sale";
  const own = tidy(l.title);
  const split = splitTitle(own);
  if (split) {
    const what = lowerFor(split.what);
    const where = withState(spaced(split.where), l);
    return `${SALE_OR_RENT.test(what) ? what : `${what} ${deal}`} in ${where}`;
  }
  if (own && PROPERTY_WORD.test(own)) {
    const text = lowerFor(own.split(/\s*\|\s*/).map(calm).join(" | "));
    return SALE_OR_RENT.test(text) ? text : `${text} ${deal}`;
  }
  // The title is only a place, such as "Buntong".
  const place = savedPlace(l);
  return `${kind || "Property"} ${deal}${place ? ` in ${place}` : ""}`;
}

/** The business name is added only while the whole title still fits on Google's line. */
export function withBrand(title: string): string {
  const full = `${title} | ${BRAND.name}`;
  // A Chinese character is about as wide as two letters.
  const width = [...full].reduce((n, c) => n + (c.charCodeAt(0) > 0x2e7f ? 2 : 1), 0);
  return width <= BRAND_FITS ? full : title;
}

/** A size worth showing. "0" and a bare "25.5" (acres with the unit left out) are not. */
function sizeOf(raw: string | null, lang: Lang): string | null {
  const v = tidy(raw);
  if (/^[\d,.\s]+$/.test(v) && Number(v.replace(/[,\s]/g, "")) < 100) return null;
  return sizeText(v, lang);
}

/** Leaves out the last facts while the text is too long for Google, so the WhatsApp line is not cut off. */
function fitted(facts: string[], write: (facts: string[]) => string, max: number): string {
  const kept = [...facts];
  while (kept.length > 1 && write(kept).length > max) kept.pop();
  return write(kept);
}

export function listingSeoDescription(l: PublicListing, lang: Lang): string {
  const kind = kindOf(l, lang) || { en: "Property", ms: "Hartanah", zh: "房产" }[lang];
  const own = splitTitle(tidy(l.title));
  const place = lang === "en" && own ? withState(spaced(own.where), l) : placeIn(l, lang);
  const price = formatPrice(l, lang);
  const beds = l.bedrooms ?? 0;
  const baths = l.bathrooms ?? 0;
  const land = landSizeText(l, lang);
  const built = sizeOf(l.built_up, lang);
  // If the title says Freehold and the details say Leasehold, say neither.
  const saved = tidy(l.tenure).toLowerCase();
  const other = saved === "freehold" ? "leasehold" : "freehold";
  const tenure = saved && !has(l.title ?? "", other) ? valueText(l.tenure, lang) : "";
  const rent = isRent(l);

  if (lang === "zh") {
    const facts = [beds && `${beds}房`, baths && `${baths}浴`, land && `土地 ${land}`, built && `建筑 ${built}`, tenure].filter(Boolean) as string[];
    return fitted(facts, (f) => `${place && `${place} `}${kind}${rent ? "出租" : "出售"}${price ? `，${price}` : ""}。${f.length ? `${f.join("，")}。` : ""}查看照片，WhatsApp 联系 Max (REN ${BRAND.renNumber}) 预约看房。`, DESCRIPTION_MAX.zh);
  }
  if (lang === "ms") {
    const facts = [beds && `${beds} bilik tidur`, baths && `${baths} bilik air`, land && `tanah ${land}`, built && `binaan ${built}`, tenure.toLowerCase()].filter(Boolean) as string[];
    return fitted(facts, (f) => `${kind} untuk ${rent ? "disewa" : "dijual"}${place && ` di ${place}`}${price ? `, ${price}` : ""}. ${f.length ? `${upper(f.join(", "))}. ` : ""}Lihat gambar dan WhatsApp Max (REN ${BRAND.renNumber}) untuk lawatan.`, DESCRIPTION_MAX.ms);
  }
  const facts = [
    beds && `${beds} bedroom${beds > 1 ? "s" : ""}`,
    baths && `${baths} bathroom${baths > 1 ? "s" : ""}`,
    land && `land ${land}`,
    built && `built-up ${built}`,
    tenure.toLowerCase(),
  ].filter(Boolean) as string[];
  return fitted(facts, (f) => `${kind} for ${rent ? "rent" : "sale"}${place && ` in ${place}`}${price ? `, ${price}` : ""}. ${f.length ? `${upper(f.join(", "))}. ` : ""}See photos and WhatsApp Max (REN ${BRAND.renNumber}) to view.`, DESCRIPTION_MAX.en);
}

const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Category pages: /residential, /commercial, /industrial, /land. */
type Seo = { title: string; description: string };
const REN = BRAND.renNumber;
export const CATEGORY_SEO: Record<"residential" | "commercial" | "industrial" | "land", Record<Lang, Seo>> = {
  residential: {
    en: { title: "Residential Property for Sale & Rent in Ipoh, Perak", description: `Terrace houses, semi-Ds, bungalows and condos for sale and rent in Ipoh and Perak. Compare prices, sizes and photos, then WhatsApp Max (REN ${REN}).` },
    ms: { title: "Hartanah Kediaman Dijual & Disewa di Ipoh, Perak", description: `Rumah teres, rumah berkembar, banglo dan kondominium untuk dijual dan disewa di Ipoh dan Perak. Lihat harga, saiz dan gambar, kemudian WhatsApp Max (REN ${REN}).` },
    zh: { title: "怡保住宅出售与出租 | 霹雳房产", description: `怡保及霹雳的排屋、半独立式住宅、洋房和公寓出售与出租。查看价格、面积和照片，WhatsApp 联系 Max (REN ${REN})。` },
  },
  commercial: {
    en: { title: "Shops & Offices for Sale & Rent in Ipoh, Perak", description: `Shop lots, offices and commercial bungalows for sale and rent in Ipoh and Perak. Compare prices, sizes and photos, then WhatsApp Max (REN ${REN}).` },
    ms: { title: "Kedai & Pejabat Dijual & Disewa di Ipoh, Perak", description: `Lot kedai, pejabat dan banglo komersial untuk dijual dan disewa di Ipoh dan Perak. Lihat harga, saiz dan gambar, kemudian WhatsApp Max (REN ${REN}).` },
    zh: { title: "怡保店屋与办公室出售出租 | 霹雳", description: `怡保及霹雳的店屋、办公室和商业洋房出售与出租。查看价格、面积和照片，WhatsApp 联系 Max (REN ${REN})。` },
  },
  industrial: {
    en: { title: "Factories & Warehouses for Sale & Rent in Ipoh, Perak", description: `Detached, semi-D and terrace factories and warehouses for sale and rent in Ipoh and Perak. Compare prices, sizes and photos, then WhatsApp Max (REN ${REN}).` },
    ms: { title: "Kilang & Gudang Dijual & Disewa di Ipoh, Perak", description: `Kilang berasingan, semi-D, teres dan gudang untuk dijual dan disewa di Ipoh dan Perak. Lihat harga, saiz dan gambar, kemudian WhatsApp Max (REN ${REN}).` },
    zh: { title: "怡保工厂与仓库出售出租 | 霹雳", description: `怡保及霹雳的独立式、半独立式工厂和仓库出售与出租。查看价格、面积和照片，WhatsApp 联系 Max (REN ${REN})。` },
  },
  land: {
    en: { title: "Land Listings for Sale & Rent in Ipoh, Perak", description: `Residential, industrial and agricultural land in Ipoh and Perak. Compare prices, land sizes and photos, then WhatsApp Max (REN ${REN}).` },
    ms: { title: "Senarai Tanah Dijual & Disewa di Ipoh, Perak", description: `Tanah kediaman, perindustrian dan pertanian di Ipoh dan Perak. Lihat harga, keluasan dan gambar, kemudian WhatsApp Max (REN ${REN}).` },
    zh: { title: "怡保土地房源出售与出租 | 霹雳", description: `怡保及霹雳的住宅、工业和农业用地。查看价格、面积和照片，WhatsApp 联系 Max (REN ${REN})。` },
  },
};
