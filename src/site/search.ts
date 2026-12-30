import type { PublicListing } from "./data";
import { CATEGORIES, groupOf } from "./categories";

/*
|--------------------------------------------------------------------------
| PUBLIC SITE SEARCH (pure, unit-tested)
|--------------------------------------------------------------------------
|
| The search lives in the address, so a search can be shared or bookmarked:
|   ?q=canning&purpose=For+Sale&type=...&area=tiger+lane&min=..&max=..
|   &beds=3&size=43560&tenure=Freehold&sort=low
| Everything from the address is checked here before it is used.
|
*/

export const SORTS = ["new", "low", "high"] as const;
export type Sort = (typeof SORTS)[number];

export type Criteria = {
  q?: string;
  purpose?: "For Sale" | "For Rent";
  category?: string;
  type?: string;
  area?: string;
  min?: number;
  max?: number;
  beds?: number;
  /** Smallest land size, in square feet. */
  size?: number;
  tenure?: "Freehold" | "Leasehold";
  sort?: Sort;
};

export type Query = { [key: string]: string | string[] | undefined };

const ACRE = 43560;

export const SALE_PRICES = [200000, 300000, 400000, 500000, 700000, 1000000, 1500000, 2000000, 3000000, 5000000, 10000000];
export const RENT_PRICES = [1000, 2000, 3000, 5000, 10000, 20000, 50000];
export const BEDS = [2, 3, 4, 5, 6];
export const SIZES: { sqft: number; acres?: number }[] = [
  { sqft: 2000 }, { sqft: 5000 }, { sqft: 10000 }, { sqft: 20000 },
  { sqft: ACRE, acres: 1 }, { sqft: 2 * ACRE, acres: 2 }, { sqft: 5 * ACRE, acres: 5 }, { sqft: 10 * ACRE, acres: 10 },
];

/** The CRM has a few older listings saved as "Sell" / "Rent". */
export function normalPurpose(value: string | null | undefined): string | null {
  const v = (value ?? "").trim();
  if (/^(for )?(sell|sale)$/i.test(v)) return "For Sale";
  if (/^(for )?rent$/i.test(v)) return "For Rent";
  return v || null;
}

const plain = (v: string | null | undefined) =>
  (v ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** "Tiger Lane" and "TigerLane" are the same place. */
export const placeKey = (v: string | null | undefined) => plain(v).replace(/ /g, "");

export function parseCriteria(query: Query): Criteria {
  const one = (k: string) => {
    const v = query[k];
    return (Array.isArray(v) ? v[0] : v ?? "").trim().slice(0, 80);
  };
  const num = (k: string) => {
    const v = one(k);
    return /^\d{1,10}$/.test(v) && Number(v) > 0 ? Number(v) : undefined;
  };

  // The property type box sends "Residential|Bungalow / Villa".
  const [rawCategory, rawType] = one("category").split("|");
  const category = CATEGORIES.find((c) => c.category === rawCategory)?.category;

  let min = num("min");
  let max = num("max");
  if (min && max && min > max) [min, max] = [max, min];

  const purpose = normalPurpose(one("purpose"));
  const tenure = one("tenure");
  const sort = one("sort");

  return {
    q: one("q") || undefined,
    // A price means something different for sale and for rent: without a choice it is a sale price.
    purpose: purpose === "For Sale" || purpose === "For Rent" ? purpose : min || max ? "For Sale" : undefined,
    category,
    type: rawType || one("type") || undefined,
    area: placeKey(one("area")) || undefined,
    min,
    max,
    beds: num("beds"),
    size: num("size"),
    tenure: tenure === "Freehold" || tenure === "Leasehold" ? tenure : undefined,
    sort: sort === "low" || sort === "high" ? sort : undefined,
  };
}

/** The page address for a search: a category goes to its own page. */
export function searchHref(base: string, c: Criteria): string {
  const slug = CATEGORIES.find((x) => x.category === c.category)?.slug;
  const params = new URLSearchParams();
  const set = (k: string, v: string | number | undefined) => { if (v) params.set(k, String(v)); };
  set("q", c.q);
  set("purpose", c.purpose);
  if (slug) set("type", c.type);
  set("area", c.area);
  set("min", c.min);
  set("max", c.max);
  set("beds", c.beds);
  set("size", c.size);
  set("tenure", c.tenure);
  set("sort", c.sort);
  const qs = params.toString();
  return `${slug ? `${base}/${slug}` : base || "/"}${qs ? `?${qs}` : ""}`;
}

/** True when the visitor asked for more than "buy" or "rent". */
export function isDetailed(c: Criteria): boolean {
  return Boolean(c.q || c.area || c.min || c.max || c.beds || c.size || c.tenure || c.sort);
}

/** Land size in square feet. A bare number under 100 is acres ("25.5"), as nobody sells 25 sqft of land. */
export function landSqft(value: string | null | undefined): number | null {
  const m = /([\d,]+(?:\.\d+)?)\s*(\S*)/.exec(value ?? "");
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ""));
  if (!Number.isFinite(n) || n <= 0) return null;
  if (/^ac|^ekar|^英亩/i.test(m[2])) return n * ACRE;
  if (/^(sqm|m2|m²)/i.test(m[2])) return n * 10.7639;
  return n < 100 ? n * ACRE : n;
}

/* Words people use for the same thing. The listings mix English, Malay and Chinese. */
const SAME: string[][] = [
  ["taman", "garden", "花园"],
  ["house", "houses", "home", "rumah", "residential", "房子", "屋子", "住宅"],
  ["terrace", "teres", "link", "排屋"],
  ["bungalow", "banglo", "villa", "洋房", "别墅"],
  ["semi", "berkembar", "半独立"],
  ["condo", "condominium", "apartment", "kondominium", "pangsapuri", "公寓"],
  ["shop", "shoplot", "kedai", "店", "店屋", "店铺"],
  ["factory", "kilang", "工厂"],
  ["warehouse", "gudang", "仓库"],
  ["land", "tanah", "土地", "地皮"],
  ["industrial", "perindustrian", "perusahaan", "工业"],
  ["agriculture", "agricultural", "pertanian", "农业"],
  ["ipoh", "怡保"],
  ["perak", "霹雳"],
];
const SKIP = new Set(["for", "in", "at", "near", "the", "a", "and", "di", "untuk", "dijual", "sale", "jual", "buy", "beli", "property", "hartanah", "lot"]);

const isLatin = (w: string) => /^[a-z0-9]+$/.test(w);

function hasWord(hay: string, squashed: string, word: string): boolean {
  if (!isLatin(word)) return hay.includes(word);
  // Matches the start of a word; a longer word may also be written together ("tigerlane").
  return ` ${hay}`.includes(` ${word}`) || (word.length >= 6 && squashed.includes(word));
}

export function matchesText(l: PublicListing, q: string): boolean {
  const hay = plain([
    l.title, l.title_ms, l.title_zh, l.headline, l.area, l.city, l.state,
    l.category, l.property_type, l.property_sub_type, l.unit_type, l.land_type,
  ].filter(Boolean).join(" "));
  const squashed = hay.replace(/ /g, "");
  const words = plain(q).split(" ").filter((w) => w && !SKIP.has(w));
  return words.every((w) => {
    const group = SAME.find((g) => g.includes(w)) ?? [w];
    return group.some((s) => hasWord(hay, squashed, s));
  });
}

export function searchListings(listings: PublicListing[], c: Criteria): PublicListing[] {
  const found = listings.filter((l) => {
    const price = Number(l.price ?? 0);
    if (c.purpose && normalPurpose(l.purpose) !== c.purpose) return false;
    if (c.category && l.category !== c.category) return false;
    if (c.category && c.type && groupOf(l) !== c.type) return false;
    if (c.area && placeKey(l.area) !== c.area && placeKey(l.city) !== c.area) return false;
    if (c.min && !(price >= c.min)) return false;
    if (c.max && !(price > 0 && price <= c.max)) return false;
    if (c.beds && !((l.bedrooms ?? 0) >= c.beds)) return false;
    if (c.size && !((landSqft(l.land_size) ?? 0) >= c.size)) return false;
    if (c.tenure && (l.tenure ?? "").trim() !== c.tenure) return false;
    if (c.q && !matchesText(l, c.q)) return false;
    return true;
  });
  if (!c.sort) return found; // already newest first
  // Listings without a price go last either way.
  const price = (l: PublicListing) => Number(l.price ?? 0) || (c.sort === "low" ? Infinity : -Infinity);
  return [...found].sort((a, b) => (c.sort === "low" ? price(a) - price(b) : price(b) - price(a)) || b.id - a.id);
}

export type Place = { key: string; name: string; count: number };

/** The places that have listings: towns (most listings first) and areas (A to Z). */
export function placesFor(listings: PublicListing[]): { towns: Place[]; areas: Place[] } {
  const collect = (pick: (l: PublicListing) => string | null) => {
    const map = new Map<string, Place>();
    for (const l of listings) {
      const name = (pick(l) ?? "").trim();
      const key = placeKey(name);
      if (!key) continue;
      const seen = map.get(key);
      if (!seen) map.set(key, { key, name, count: 1 });
      else {
        seen.count++;
        if (name.length > seen.name.length) seen.name = name; // "Tiger Lane", not "TigerLane"
      }
    }
    return [...map.values()];
  };
  const towns = collect((l) => l.city).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const townKeys = new Set(towns.map((p) => p.key));
  const areas = collect((l) => l.area).filter((p) => !townKeys.has(p.key)).sort((a, b) => a.name.localeCompare(b.name));
  return { towns, areas };
}
