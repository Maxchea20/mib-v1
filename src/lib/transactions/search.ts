/*
|--------------------------------------------------------------------------
| TRANSACTION SEARCH (private page, behind login)
|--------------------------------------------------------------------------
|
| Pure helpers for the /transactions page: read the search form, clean the
| text so it is safe inside a database filter, and hide anything in a name
| field that looks like an IC number. Names are shown on the private page
| only; IC numbers are never shown.
|
*/

export const PAGE_SIZE = 50;

export const DISTRICTS = [
  "KINTA",
  "MANJUNG",
  "KUALA KANGSAR",
  "KERIAN",
  "BATANG PADANG",
  "KAMPAR",
  "HULU PERAK",
  "SELAMA",
  "MUALLIM",
  "BAGAN DATUK",
  "CAMERON HIGHLAND",
] as const;

export const CATEGORIES = [
  "KEDIAMAN",
  "PERDAGANGAN",
  "INDUSTRI",
  "PERTANIAN",
  "PEMBANGUNAN",
  "BANGUNAN",
  "TANAH & BANGUNAN",
] as const;

export const SORTS = {
  newest: "Newest first",
  oldest: "Oldest first",
  priceHigh: "Price: high to low",
  priceLow: "Price: low to high",
} as const;
export type SortKey = keyof typeof SORTS;

export type Filters = {
  q: string;
  name: string;
  district: string;
  township: string;
  category: string;
  minPrice: number | null;
  maxPrice: number | null;
  fromYear: number | null;
  toYear: number | null;
  withPrice: boolean;
  sort: SortKey;
  page: number;
};

type Raw = Record<string, string | string[] | undefined>;

function one(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

/** Keep letters, digits, spaces and a few safe marks. Removes everything that has a meaning inside a filter. */
export function cleanText(v: string): string {
  return v.replace(/[^\p{L}\p{N}\s.\-/']/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}

function num(v: string): number | null {
  const n = Number(v.replace(/[, ]/g, ""));
  return v.trim() !== "" && Number.isFinite(n) && n >= 0 ? n : null;
}

function year(v: string): number | null {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1900 && n <= 2100 ? n : null;
}

/** Place names keep brackets and commas, but lose the characters that act as wildcards. */
export function cleanTownship(v: string): string {
  return v.replace(/[%_\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

export function parseFilters(raw: Raw): Filters {
  const sort = one(raw.sort) as SortKey;
  const district = one(raw.district);
  const category = one(raw.category);
  const page = Math.floor(Number(one(raw.page)));
  return {
    q: cleanText(one(raw.q)),
    name: cleanText(one(raw.name)),
    township: cleanTownship(one(raw.township)),
    district: (DISTRICTS as readonly string[]).includes(district) ? district : "",
    category: (CATEGORIES as readonly string[]).includes(category) ? category : "",
    minPrice: num(one(raw.minPrice)),
    maxPrice: num(one(raw.maxPrice)),
    fromYear: year(one(raw.fromYear)),
    toYear: year(one(raw.toYear)),
    withPrice: one(raw.withPrice) === "1",
    sort: sort in SORTS ? sort : "newest",
    page: Number.isFinite(page) && page >= 1 && page <= 10000 ? page : 1,
  };
}

/** Query string for links (paging). */
export function toQuery(f: Filters, page: number): string {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.name) p.set("name", f.name);
  if (f.township) p.set("township", f.township);
  if (f.district) p.set("district", f.district);
  if (f.category) p.set("category", f.category);
  if (f.minPrice !== null) p.set("minPrice", String(f.minPrice));
  if (f.maxPrice !== null) p.set("maxPrice", String(f.maxPrice));
  if (f.fromYear !== null) p.set("fromYear", String(f.fromYear));
  if (f.toYear !== null) p.set("toYear", String(f.toYear));
  if (f.withPrice) p.set("withPrice", "1");
  if (f.sort !== "newest") p.set("sort", f.sort);
  if (page > 1) p.set("page", String(page));
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** Hide IC-number shapes (880101-08-1234, 880101081234) and any long digit run inside a name. */
export function maskIc(v: string | null | undefined): string {
  if (!v) return "";
  return v.replace(/\d{6}-?\d{2}-?\d{4}/g, "[hidden]").replace(/\d{8,}/g, "[hidden]");
}

/** "RM 1,234,567" from the stored text; "-" when it is blank or zero. */
export function money(v: string | null | undefined): string {
  if (!v) return "-";
  const n = Number(v.replace(/,/g, ""));
  if (!Number.isFinite(n) || n <= 0) return "-";
  return `RM ${Math.round(n).toLocaleString("en-MY")}`;
}

/** Placeholders in the source ("0", "(0)", "-", "N/A") shown as a dash. */
export function plain(v: string | null | undefined): string {
  const t = (v ?? "").trim();
  return !t || ["0", "(0)", "0.0", "0.00", "-", "N/A"].includes(t.toUpperCase()) ? "-" : t;
}
