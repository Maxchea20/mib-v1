import { LAND_PSF_GROUPS, nameScore, type Group } from "./kintaMatch";

/*
|--------------------------------------------------------------------------
| KINTA PRICE CHECK (pure functions, unit-tested)
|--------------------------------------------------------------------------
|
| Compares a listing's asking price with registered sales in the same taman and kind of
| property (Daerah Kinta, built from the land registry deals by scripts/build-kinta-prices.mjs).
| No AI. It says what the deals show; it is not a valuation: condition, renovation, lot position
| and anything after the last deal in the file are not in the data.
|
*/

export type Stats = {
  /** Deals since the start of the window. */
  n: number;
  /** Price at the 10th, 25th, 50th, 75th and 90th percentile (RM). */
  p: (number | null)[];
  psf: { n: number; med: number | null; p25: number | null; p75: number | null } | null;
  /** Median size in sq ft (land for landed, built-up for the rest). */
  size: number | null;
  /** year -> [deals, median price] */
  years: Record<string, [number, number | null]>;
  last: string;
};

/** [date, price, land sqft, built-up sqft, storeys, street] */
export type Recent = [string, number, number | null, number | null, string | null, string];

export type GroupEntry = { all: Stats; recent: Recent[] } & Record<string, Stats | Recent[]>;

export type SchemeEntry = { name: string; area: string; n: number; groups: Record<string, GroupEntry> };

export type PriceData = { built: string; from: string; to: string; rowsUsed: number; schemes: Record<string, SchemeEntry> };

export type SchemeHit = { key: string; name: string; area: string; n: number; score: number };

/** Best matching tamans for a place name, best first. A name that is clearly the best is flagged `sure`. */
export function findSchemes(data: PriceData, places: (string | null | undefined)[], limit = 6): { hits: SchemeHit[]; sure: boolean } {
  const hits: SchemeHit[] = [];
  for (const [key, s] of Object.entries(data.schemes)) {
    let best = 0;
    for (const p of places) if (p) best = Math.max(best, nameScore(p, s.name));
    if (best >= 0.45) hits.push({ key, name: s.name, area: s.area, n: s.n, score: best });
  }
  hits.sort((a, b) => b.score - a.score || b.n - a.n);
  const top = hits[0];
  const second = hits[1];
  const sure = !!top && top.score >= 0.9 && (!second || top.score - second.score >= 0.15);
  return { hits: hits.slice(0, limit), sure };
}

/** Search the taman names by what you type (all the words must appear). */
export function searchSchemes(data: PriceData, text: string, limit = 12): SchemeHit[] {
  const words = text.toUpperCase().replace(/[^A-Z0-9 ]+/g, " ").split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const out: SchemeHit[] = [];
  for (const [key, s] of Object.entries(data.schemes)) {
    const hay = `${s.name} ${s.area}`.toUpperCase();
    if (words.every((w) => hay.includes(w))) out.push({ key, name: s.name, area: s.area, n: s.n, score: 1 });
  }
  return out.sort((a, b) => b.n - a.n).slice(0, limit);
}

export type Assessment = {
  level: "below" | "typical" | "above" | "well-above" | "few";
  label: string;
  /** Asking price compared with the median, in percent (positive = above). */
  vsMedianPct: number | null;
  /** About how many percent of the deals sold for less than the asking price. */
  soldBelowPct: number | null;
  /** Asking price per sq ft against the median per sq ft, in percent. */
  vsPsfPct: number | null;
  askingPsf: number | null;
  psfLabel: string;
  weak: boolean;
};

const QUANTILES = [0.1, 0.25, 0.5, 0.75, 0.9];

/** Share of deals below the asking price, read off the percentiles (10 to 90). */
export function shareBelow(p: (number | null)[], asking: number): number | null {
  const pts = p.map((v, i) => [v, QUANTILES[i]] as const).filter((x): x is readonly [number, number] => x[0] !== null);
  if (pts.length < 3) return null;
  if (asking <= pts[0][0]) return Math.round(pts[0][1] * 100);
  if (asking >= pts[pts.length - 1][0]) return Math.round(pts[pts.length - 1][1] * 100);
  for (let i = 1; i < pts.length; i++) {
    const [v0, q0] = pts[i - 1];
    const [v1, q1] = pts[i];
    if (asking <= v1) {
      const t = v1 === v0 ? 0 : (asking - v0) / (v1 - v0);
      return Math.round((q0 + (q1 - q0) * t) * 100);
    }
  }
  return null;
}

export function assess(stats: Stats, group: Group, asking: number, sizeSqft: number | null): Assessment {
  const [p10, p25, p50, p75, p90] = stats.p;
  const weak = stats.n < 10;
  const vsMedianPct = p50 ? Math.round((asking / p50 - 1) * 100) : null;
  const soldBelowPct = shareBelow(stats.p, asking);

  let level: Assessment["level"] = "typical";
  let label = "In the typical range";
  if (weak) { level = "few"; label = "Too few deals to judge"; }
  else if (p25 !== null && asking < p25) { level = "below"; label = "Below the typical range"; }
  else if (p90 !== null && asking > p90) { level = "well-above"; label = "Well above the typical range"; }
  else if (p75 !== null && asking > p75) { level = "above"; label = "Above the typical range"; }
  void p10;

  const landGroup = LAND_PSF_GROUPS.includes(group);
  const askingPsf = sizeSqft && sizeSqft > 50 ? Math.round(asking / sizeSqft) : null;
  const med = stats.psf?.med ?? null;
  const vsPsfPct = askingPsf && med ? Math.round((askingPsf / med - 1) * 100) : null;
  return { level, label, vsMedianPct, soldBelowPct, vsPsfPct, askingPsf, psfLabel: landGroup ? "per sq ft of land" : "per sq ft built-up", weak };
}

const rm = (n: number | null) => (n === null ? "-" : `RM ${Math.round(n).toLocaleString("en-MY")}`);
const monthYear = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });

/** A short note to send the owner. No names, only what the deals show. */
export function ownerNote(opts: { place: string; group: string; stats: Stats; a: Assessment; asking: number; from: string; to: string }): string {
  const { place, group, stats, a, asking, from, to } = opts;
  const [, p25, p50, p75] = stats.p;
  const lines = [
    `Price check: ${group.toLowerCase()} in ${place}`,
    `Based on ${stats.n} registered sales, ${monthYear(from)} to ${monthYear(to)}.`,
    `Typical range: ${rm(p25)} to ${rm(p75)} (middle ${rm(p50)}).`,
    `Asking price: ${rm(asking)}${a.vsMedianPct !== null ? `, ${Math.abs(a.vsMedianPct)}% ${a.vsMedianPct >= 0 ? "above" : "below"} the middle` : ""}.`,
  ];
  if (a.soldBelowPct !== null && !a.weak) lines.push(`About ${a.soldBelowPct}% of similar sales were below this price.`);
  lines.push("From land registry records up to " + monthYear(to) + ". Condition, renovation and lot position are not included.");
  return lines.join("\n");
}
