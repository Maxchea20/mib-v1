/*
|--------------------------------------------------------------------------
| COBROKE MATCH (pure, unit-tested)
|--------------------------------------------------------------------------
|
| Compares what a cobroke agent WANTS (read from a WhatsApp message) with one of Max's listings.
|
|   - Category and purpose are filters: a factory request never lists houses or shops, and a buy
|     request never lists rentals.
|   - Every other thing they asked for becomes one row: what they want, what the listing has, and
|     a tick, a cross, or a question mark (the listing does not say).
|   - Nothing is written anywhere.
|
*/

export type Rec = Record<string, unknown>;
export type RowStatus = "match" | "no" | "unknown";
export type Row = { key: string; label: string; wanted: string; have: string; status: RowStatus; note?: string };
export type Evaluated = { rows: Row[]; matched: number; total: number; percent: number };

const SQFT_PER_ACRE = 43_560;
const SQFT_PER_SQM = 10.7639;
const SQFT_PER_HECTARE = 107_639;

const norm = (v: unknown): string =>
  String(v ?? "").trim().toLowerCase().replace(/[-_/]+/g, " ").replace(/\s+/g, " ");

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
};

const present = (v: unknown): boolean => v !== null && v !== undefined && !(typeof v === "string" && v.trim() === "") && !(Array.isArray(v) && v.length === 0);

/* ---------------------------------------------------------------- areas */

/** "2 acres", "20,000 sqft", "20 x 65 ft", "500 sqm" -> square feet. A bare number up to 100 is read as acres, above that as sq ft. */
export function parseAreaSqft(raw: unknown, unit?: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const text = norm(raw).replace(/,/g, "");
  const unitText = norm(unit);

  const dim = text.match(/(\d+(?:\.\d+)?)\s*(?:x|×|\*)\s*(\d+(?:\.\d+)?)/);
  if (dim) {
    const area = Number(dim[1]) * Number(dim[2]);
    return /\b(m|meter|metre|sqm)\b/.test(text) ? area * SQFT_PER_SQM : area;
  }

  const m = text.match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const value = Number(m[1]);
  const u = `${text} ${unitText}`;
  if (/\bacre|\bac\b/.test(u)) return value * SQFT_PER_ACRE;
  if (/\bhectare|\bha\b/.test(u)) return value * SQFT_PER_HECTARE;
  if (/\bsq ?m|\bm2\b|\bsm\b|\bmp\b|\bmeter|\bmetre/.test(u)) return value * SQFT_PER_SQM;
  if (/\bsq ?ft|\bsf\b|\bft2\b|\bsquare f|\bfeet|\bft\b/.test(u)) return value;
  return value <= 100 ? value * SQFT_PER_ACRE : value;
}

const fmtSqft = (sqft: number): string =>
  sqft >= SQFT_PER_ACRE * 0.5 ? `${(sqft / SQFT_PER_ACRE).toFixed(2).replace(/\.?0+$/, "")} acre${sqft / SQFT_PER_ACRE === 1 ? "" : "s"}` : `${Math.round(sqft).toLocaleString("en-MY")} sqft`;

export const fmtRM = (n: number): string =>
  n >= 1_000_000 ? `RM ${(n / 1_000_000).toFixed(2).replace(/\.?0+$/, "")}M` : `RM ${Math.round(n).toLocaleString("en-MY")}`;

/** How a size is shown: the listing's own words, or sq ft (plus acres when big) for a bare number. */
function haveSize(raw: unknown, sqft: number): string {
  const text = String(raw).trim();
  if (/[a-z]/i.test(text)) return text;
  const acres = sqft / SQFT_PER_ACRE;
  return `${Math.round(sqft).toLocaleString("en-MY")} sqft${sqft >= 10_890 ? ` (${acres.toFixed(2).replace(/\.?0+$/, "")} acres)` : ""}`;
}

function rangeText(min: number | null, max: number | null, fmt: (n: number) => string): string {
  if (min !== null && max !== null) return min === max ? fmt(min) : `${fmt(min)} to ${fmt(max)}`;
  if (max !== null) return `up to ${fmt(max)}`;
  if (min !== null) return `at least ${fmt(min)}`;
  return "";
}

/* ------------------------------------------------------------- filters */

export function purposeMatches(wanted: unknown, listingPurpose: unknown): boolean {
  const w = norm(wanted);
  const l = norm(listingPurpose);
  if (w === "buy") return ["sale", "sell", "for sale"].includes(l);
  if (w === "rent") return ["rent", "rental", "for rent"].includes(l);
  return true;
}

/** Industrial only shows industrial, residential only residential, and so on. Purpose must agree too. */
export function inScope(req: Rec, listing: Rec): boolean {
  if (present(req.category) && norm(req.category) !== norm(listing.category)) return false;
  if (present(req.purpose) && !purposeMatches(req.purpose, listing.purpose)) return false;
  return true;
}

/* --------------------------------------------------------------- rows */

const list = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean) : []);

function sizeRow(key: string, label: string, min: unknown, max: unknown, unit: unknown, haveRaw: unknown): Row | null {
  const lo = parseAreaSqft(min, unit);
  const hi = parseAreaSqft(max, unit);
  if (lo === null && hi === null) return null;
  const wanted = rangeText(lo, hi, fmtSqft);
  const have = parseAreaSqft(haveRaw);
  if (have === null) return { key, label, wanted, have: present(haveRaw) ? String(haveRaw) : "not stated", status: "unknown" };
  const ok = (lo === null || have >= lo * 0.97) && (hi === null || have <= hi * 1.03);
  return { key, label, wanted, have: haveSize(haveRaw, have), status: ok ? "match" : "no" };
}

const TYPE_WORDS: [string, RegExp][] = [
  ["semi-detached", /semi ?d\b|semi detach/],
  ["bungalow", /bungalow/],
  ["terrace", /terrace|teres|\bsth\b|\bdsth\b/],
  ["condo", /condo|condominium|apartment|apt\b|flat/],
  ["townhouse", /townhouse|town house/],
  ["cluster", /cluster/],
  ["shop", /shop|kedai/],
  ["office", /office|pejabat/],
  ["factory", /factory|kilang/],
  ["warehouse", /warehouse|gudang/],
  ["land", /\bland\b|tanah/],
];

/** Words a person asked for, as the canonical names above. Falls back to plain words. */
function typeWords(text: string): string[] {
  const t = norm(text);
  const hit = TYPE_WORDS.filter(([, re]) => re.test(t)).map(([name]) => name);
  if (hit.length) return hit;
  return t.split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !["and", "with", "the", "for"].includes(w));
}

function typeRow(key: string, label: string, wantedRaw: unknown, haveParts: unknown[], titleParts: unknown[]): Row | null {
  if (!present(wantedRaw)) return null;
  const wanted = String(wantedRaw);
  const want = typeWords(wanted);
  const haveText = haveParts.filter(present).map(String).join(" ");
  const alsoText = titleParts.filter(present).map(String).join(" ");
  const pool = norm(`${haveText} ${alsoText}`);
  const found = want.some((w) => {
    const re = TYPE_WORDS.find(([name]) => name === w)?.[1];
    return re ? re.test(pool) : pool.includes(w);
  });
  const shown = haveText || "not stated";
  if (!pool) return { key, label, wanted, have: shown, status: "unknown" };
  return { key, label, wanted, have: shown, status: found ? "match" : "no" };
}

function minRow(key: string, label: string, wanted: unknown, unit: string, have: unknown): Row | null {
  const w = num(wanted);
  if (w === null) return null;
  const h = num(have);
  const wantedText = `${w}${unit ? ` ${unit}` : ""} or more`;
  if (h === null) return { key, label, wanted: wantedText, have: "not stated", status: "unknown" };
  return { key, label, wanted: wantedText, have: `${h}${unit ? ` ${unit}` : ""}`, status: h >= w ? "match" : "no" };
}

function textRow(key: string, label: string, wantedRaw: unknown, haveRaw: unknown): Row | null {
  if (!present(wantedRaw)) return null;
  const wanted = String(wantedRaw);
  if (!present(haveRaw)) return { key, label, wanted, have: "not stated", status: "unknown" };
  const w = norm(wanted);
  const h = norm(haveRaw);
  return { key, label, wanted, have: String(haveRaw), status: h.includes(w) || w.includes(h) ? "match" : "no" };
}

/** All the rows for one listing. */
export function evaluate(req: Rec, listing: Rec): Evaluated {
  const rows: Row[] = [];
  const add = (r: Row | null) => r && rows.push(r);

  // location: any of the places they listed, found in the listing's area, city or title
  const keywords = list(req.location_keywords);
  const place = keywords.length ? keywords : present(req.preferred_location) ? [String(req.preferred_location)] : [];
  if (place.length) {
    const haystack = norm(`${listing.area ?? ""} ${listing.city ?? ""} ${listing.title ?? ""}`);
    const have = [listing.area, listing.city].filter(present).join(", ") || "not stated";
    const hit = place.find((p) => norm(p) && haystack.includes(norm(p)));
    add({ key: "location", label: "Location", wanted: place.join(", "), have, status: !haystack.trim() ? "unknown" : hit ? "match" : "no" });
  }

  // budget: one figure means "up to"; a real range keeps both ends. 10% room on the top end.
  const bMin = num(req.budget_min);
  const bMax = num(req.budget_max) ?? num(req.budget);
  if (bMin !== null || bMax !== null) {
    const isRange = bMin !== null && bMax !== null && bMin !== bMax;
    const lo = isRange ? bMin : null;
    const hi = bMax ?? bMin;
    const price = num(listing.price);
    const wanted = rangeText(lo, hi, fmtRM);
    if (price === null) add({ key: "budget", label: "Budget", wanted, have: "no price", status: "unknown" });
    else {
      const ok = (lo === null || price >= lo * 0.9) && (hi === null || price <= hi * 1.1);
      add({ key: "budget", label: "Budget", wanted, have: fmtRM(price), status: ok ? "match" : "no" });
    }
  }

  // sizes
  const category = norm(req.category);
  const industrial = category === "industrial";
  add(sizeRow("land", "Land size", req.industrial_land_size_min ?? req.land_size_min ?? (num(req.industrial_land_size) ?? num(req.land_size)), req.industrial_land_size_max ?? req.land_size_max ?? (num(req.industrial_land_size) ?? num(req.land_size)), req.industrial_land_size_unit ?? req.land_size_unit, industrial ? listing.industrial_land_size ?? listing.land_size : listing.land_size));
  add(sizeRow("builtup", "Built-up", req.built_up_min ?? req.industrial_built_up_min ?? req.industrial_built_up, req.built_up_max ?? req.industrial_built_up_max, req.built_up_unit ?? req.industrial_built_up_unit ?? req.industrial_land_size_unit, listing.built_up ?? listing.industrial_built_up));

  // The land can never be smaller than the building they want on it.
  const landRow = rows.find((r) => r.key === "land");
  const buildRow = rows.find((r) => r.key === "builtup");
  const builtMin = parseAreaSqft(req.built_up_min ?? req.industrial_built_up_min ?? req.industrial_built_up, req.built_up_unit ?? req.industrial_built_up_unit ?? req.industrial_land_size_unit);
  const landHave = parseAreaSqft(industrial ? listing.industrial_land_size ?? listing.land_size : listing.land_size);
  if (landRow && buildRow && builtMin !== null && landHave !== null && landHave < builtMin * 0.97) {
    landRow.status = "no";
    landRow.note = `The land is smaller than the ${fmtSqft(builtMin)} building they want.`;
  }

  // types
  add(typeRow("industrial_type", "Property type", req.industrial_property_type, [listing.industrial_property_type], [listing.title]));
  add(typeRow("commercial_type", "Property type", req.commercial_type, [listing.commercial_type], [listing.title]));
  add(typeRow("residential_type", "Property type", req.residential_type, [listing.residential_type], [listing.title]));
  add(textRow("zoning", "Zoning", req.industrial_zoning, listing.industrial_zoning));
  if (present(req.residential_storey)) {
    const w = norm(req.residential_storey);
    const double = /double|2 ?stor|2 ?sty|^2$/.test(w);
    const single = /single|1 ?stor|1 ?sty|^1$/.test(w);
    const pool = norm(`${listing.residential_storey ?? ""} ${listing.title ?? ""}`);
    const isDouble = /double|2 ?stor|2 ?sty/.test(pool);
    const isSingle = /single|1 ?stor|1 ?sty/.test(pool);
    const shown = present(listing.residential_storey) ? String(listing.residential_storey) : "not stated";
    const status: RowStatus = !pool.trim() || (!isDouble && !isSingle) ? "unknown" : (double && isDouble) || (single && isSingle) || (!double && !single && pool.includes(w)) ? "match" : "no";
    rows.push({ key: "storey", label: "Storey", wanted: String(req.residential_storey), have: shown, status });
  }
  add(minRow("bedrooms", "Bedrooms", req.bedrooms, "", listing.bedrooms));
  add(minRow("bathrooms", "Bathrooms", req.bathrooms, "", listing.bathrooms));
  add(minRow("ceiling", "Ceiling height", req.industrial_ceiling_height, String(req.industrial_ceiling_height_unit ?? "ft"), listing.industrial_ceiling_height));
  add(minRow("power", "Power supply", req.industrial_power_supply, String(req.industrial_power_supply_unit ?? "Amp"), listing.industrial_power_supply));
  add(textRow("land_type", "Land type", req.land_type, listing.land_type));
  add(textRow("tenure", "Tenure", req.tenure, listing.tenure));
  add(textRow("facing", "Facing", req.facing, listing.facing));

  const matched = rows.filter((r) => r.status === "match").length;
  const total = rows.length;
  return { rows, matched, total, percent: total === 0 ? 100 : Math.round((matched / total) * 100) };
}

/** Best first: more ticks, then fewer crosses, then lower id. */
export function rankMatches<T extends { evaluated: Evaluated; listing: Rec }>(items: T[]): T[] {
  return [...items].sort(
    (a, b) =>
      b.evaluated.percent - a.evaluated.percent ||
      b.evaluated.matched - a.evaluated.matched ||
      Number(a.listing.id ?? 0) - Number(b.listing.id ?? 0)
  );
}

/** One short line for the top of the results, from the same fields. */
export function wantSummary(req: Rec): string[] {
  const out: string[] = [];
  if (present(req.category)) out.push(String(req.category));
  if (present(req.purpose)) out.push(norm(req.purpose) === "buy" ? "Buy" : norm(req.purpose) === "rent" ? "Rent" : String(req.purpose));
  for (const r of evaluate(req, {}).rows) if (r.key !== "location" || r.wanted) out.push(`${r.label}: ${r.wanted}`);
  return out;
}

/* ---------------------------------------------------- nearby areas (AI) */

export type NearbyAsk = { id: number; place: string };
type NearbyItem = { listing: { id: number; area: string | null; city: string | null }; evaluated: Evaluated };

/** Listings that failed only on location: these are the ones worth asking the AI "is it nearby?" about. Capped. */
export function nearbyAsks(items: NearbyItem[], cap = 40): NearbyAsk[] {
  const out: NearbyAsk[] = [];
  for (const it of items) {
    const loc = it.evaluated.rows.find((r) => r.key === "location");
    if (!loc || loc.status !== "no") continue;
    const place = [it.listing.area, it.listing.city].filter(Boolean).join(", ").trim();
    if (!place) continue;
    out.push({ id: it.listing.id, place });
    if (out.length >= cap) break;
  }
  return out;
}

/** Keeps only well-formed answers about ids we asked for. Notes are trimmed and short. */
export function cleanNearby(raw: unknown, asked: number[]): Record<number, string> {
  const out: Record<number, string> = {};
  const list = raw && typeof raw === "object" && Array.isArray((raw as Rec).results) ? ((raw as Rec).results as unknown[]) : [];
  for (const r of list) {
    if (!r || typeof r !== "object") continue;
    const { id, nearby, note } = r as Rec;
    const n = Number(id);
    if (!asked.includes(n) || nearby !== true) continue;
    out[n] = String(note ?? "Nearby").trim().slice(0, 100) || "Nearby";
  }
  return out;
}
