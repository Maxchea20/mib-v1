/*
|--------------------------------------------------------------------------
| CLIENT INFO SHEET: what is safe and tidy to show a customer (pure, unit-tested)
|--------------------------------------------------------------------------
|
| The internal sheet shows everything. The client sheet never shows the co-broke agent, their company, phone
| numbers, emails or links copied from their post, and it adds units to bare numbers ("30" becomes "30 ft").
|
*/

import { mediumUrlFor } from "./photoSize";
import { orderedPhotoUrls, placeOf, sizeWithUnit, type SharePhoto } from "./shareKit";

export type SheetOptions = {
  /** Show Max Chea's WhatsApp and REN in the footer. */
  contact: boolean;
  /** Show the asking price. */
  price: boolean;
  /** How many photos: 0 (none), 4 or 7. */
  photos: 0 | 4 | 7;
};
export const DEFAULT_OPTIONS: SheetOptions = { contact: true, price: true, photos: 7 };

const PHONE = /(?:\+?6?0)?[\s-]*\(?\d{2,3}\)?[\s-]*\d{3,4}[\s-]*\d{3,4}\b/;
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/;
const LINK = /https?:\/\/\S+|www\.\S+/i;
// words that mean "this line is about the agent or how to reach them"
const CONTACT_LINE = /\b(sdn\.?\s*bhd|bhd\b|berhad|REN\s*\d{3,6}|firm\s*(no|reg)|reg(istered)?\s*(no|agent)|whats?app|wasap|call|hubungi|contact|enquir|inquir|viewing|view this|arrange)\b/i;
const ENDS_WITH_COLON = /:\s*$/;

const digitsLong = (line: string) => (line.match(/\d/g) ?? []).length >= 9 && PHONE.test(line);

/**
 * The remarks without anything that points to the co-broke agent: lines with phone numbers, emails, links,
 * the agent's name or company, and "contact us" lines (and a heading left hanging above them).
 * Bullets "*" become "•". The title repeated at the top is dropped.
 */
export function cleanRemarks(text: string | null | undefined, opts: { agentName?: string | null; title?: string | null } = {}): string {
  const agent = (opts.agentName ?? "").trim().toLowerCase();
  const title = (opts.title ?? "").trim().toLowerCase();
  const lines = String(text ?? "").replace(/\r/g, "").split("\n");
  const kept: string[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (line) {
      const lower = line.toLowerCase();
      if (digitsLong(line) || EMAIL.test(line) || LINK.test(line)) continue;
      if (CONTACT_LINE.test(line)) continue;
      if (agent && agent.length >= 3 && lower.includes(agent)) continue;
      if (title && lower === title) continue;
    }
    kept.push(line);
  }
  // a name line right before the end (a signature such as "Max Chea") has no meaning without its contact line
  const out = kept.join("\n").replace(/\n{3,}/g, "\n\n").trim().split("\n");
  while (out.length && (ENDS_WITH_COLON.test(out[out.length - 1]) || out[out.length - 1].trim() === "")) out.pop();
  return out.map((l) => l.replace(/^\s*[*-]\s+/, "• ")).join("\n").trim();
}

const bare = (v: string) => /^[\d,.\s]+$/.test(v.trim());
const grouped = (v: string) => {
  const n = Number(v.replace(/,/g, ""));
  return Number.isFinite(n) ? n.toLocaleString("en-MY") : v.trim();
};

/** "22108" -> "22,108 sqft"; text that already has a unit is kept. */
export function areaText(v: string | number | null | undefined): string {
  const t = String(v ?? "").trim();
  if (!t) return "";
  return bare(t) ? `${grouped(t)} sqft` : sizeWithUnit(t);
}
/** "30" -> "30 ft". */
export function heightText(v: string | number | null | undefined): string {
  const t = String(v ?? "").trim();
  return !t ? "" : bare(t) ? `${grouped(t)} ft` : t;
}
/** "100" -> "100 Amps". */
export function powerText(v: string | number | null | undefined): string {
  const t = String(v ?? "").trim();
  return !t ? "" : bare(t) ? `${grouped(t)} Amps` : t;
}

export type Row = { label: string; value: string };

/** The property details for the sheet, only the ones that have a value. */
export function detailRows(l: Record<string, unknown>): Row[] {
  const s = (k: string) => (l[k] === null || l[k] === undefined ? "" : String(l[k]).trim());
  const rows: Row[] = [];
  const add = (label: string, value: string) => {
    if (value) rows.push({ label, value });
  };
  add("Type", s("property_sub_type") || s("industrial_property_type") || s("commercial_type") || s("residential_type") || s("property_type") || s("land_type"));
  add("Tenure", s("tenure"));
  add("Land size", areaText(l.land_size as string));
  add("Built-up", areaText(l.built_up as string));
  if (Number(l.bedrooms) > 0) add("Bedrooms", s("bedrooms"));
  if (Number(l.bathrooms) > 0) add("Bathrooms", s("bathrooms"));
  if (Number(l.parking_spaces) > 0) add("Parking", s("parking_spaces"));
  add("Furnishing", s("furnishing"));
  add("Condition", s("condition"));
  add("Zoning", s("industrial_zoning"));
  add("Ceiling height", heightText(l.industrial_ceiling_height as string));
  add("Power supply", powerText(l.industrial_power_supply as string));
  add("Electricity", s("electricity_phase"));
  add("Facing", s("facing"));
  add("Title", s("title_type"));
  return rows;
}

/** Mid-size copies of the photos for the sheet (cover first), as many as chosen; the original when no copy exists. */
export function sheetPhotoUrls(category: string | null | undefined, photos: SharePhoto[] | null | undefined, count: number): string[] {
  if (count <= 0) return [];
  return orderedPhotoUrls(category, photos).slice(0, count).map((u) => mediumUrlFor(u) ?? u);
}

export const placeLine = (l: { area?: string | null; city?: string | null; state?: string | null }) => placeOf(l);
