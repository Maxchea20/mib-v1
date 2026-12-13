/*
| Kinta price check: shared helpers to match a listing's taman name to the transaction data.
| Used by the data builder script (scripts/build-kinta-prices.mjs) and by the app, so a name is
| tidied the same way in both. No imports, so Node can run it directly.
*/

const WORD_FIX: Record<string, string> = {
  TMN: "TAMAN", TMNN: "TAMAN", BDR: "BANDAR", SG: "SUNGAI", SUNGEI: "SUNGAI", SUNGAI: "SUNGAI",
  KG: "KAMPUNG", KPG: "KAMPUNG", JLN: "JALAN", SERI: "SRI", PERSIARAN: "PERSIARAN", PRSN: "PERSIARAN",
};

/** Words that say what kind of place it is but not which one. */
const GENERIC = new Set(["TAMAN", "BANDAR", "KAMPUNG", "JALAN", "PERUMAHAN", "SKIM", "DAN", "OFF", "IPOH", "PERAK", "LOT", "PT", "THE", "AND", "RESIDENCE", "RESIDENCES", "RESIDENSI", "PHASE", "FASA"]);

/** "TMN Meru 2 - Scientex" -> "TAMAN MERU 2 SCIENTEX". */
export function normalizeName(raw: unknown): string {
  return String(raw ?? "")
    .toUpperCase()
    .replace(/&/g, " AND ")
    .replace(/@/g, " ")
    .replace(/[^A-Z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => WORD_FIX[w] ?? w)
    .join(" ");
}

/** The words that identify the place (generic words like TAMAN left out). */
export function nameTokens(raw: unknown): string[] {
  return normalizeName(raw).split(" ").filter((w) => w && !GENERIC.has(w));
}

/** 0 to 1: how well a listing's place name matches a taman name from the data. */
export function nameScore(listingPlace: unknown, schemeName: unknown): number {
  const a = nameTokens(listingPlace);
  const b = nameTokens(schemeName);
  if (a.length === 0 || b.length === 0) return 0;
  if (normalizeName(listingPlace) === normalizeName(schemeName)) return 1;
  const setB = new Set(b);
  const inter = a.filter((t) => setB.has(t)).length;
  if (inter === 0) return 0;
  return 0.6 * (inter / a.length) + 0.4 * (inter / b.length);
}

/** Kinds of property, the same names in the data and for a listing. */
export const GROUPS = [
  "Terrace", "Low-cost terrace", "Semi-D", "Detached", "Condo / flat", "Low-cost flat",
  "Shop / office", "Unit in complex", "Terrace factory", "Semi-D factory", "Detached factory", "Industrial land",
] as const;
export type Group = (typeof GROUPS)[number];

/** Groups priced by land size (the rest by built-up size). */
export const LAND_PSF_GROUPS: Group[] = ["Terrace", "Low-cost terrace", "Semi-D", "Detached", "Terrace factory", "Semi-D factory", "Detached factory", "Industrial land"];

/** A transaction row (the fields the extractor keeps) -> its group, or null when it is not covered. */
export function groupOfDeal(category: string | null | undefined, type: string | null | undefined): Group | null {
  const t = String(type ?? "").replace(/^\(\d+(\.\d+)?\)\s*/, "").toUpperCase();
  const plot = /PLOT|TANAH KOSONG|TANAH/.test(t);
  if (category === "KEDIAMAN") {
    if (plot) return null;
    const low = /KOS RENDAH|KOS SEDERHANA/.test(t);
    if (/KONDO|APARTMEN|PANGSAPURI|SERVIS|FLAT/.test(t)) return low ? "Low-cost flat" : "Condo / flat";
    if (/TERES/.test(t)) return low ? "Low-cost terrace" : "Terrace";
    if (low) return "Low-cost flat";
    if (/BERKEMBAR/.test(t)) return "Semi-D";
    if (/SESEBUAH|BANGLO|REKA BENTUK/.test(t)) return "Detached";
    return null;
  }
  if (category === "PERDAGANGAN") {
    if (plot) return null;
    if (/UNIT|KOMPLEK|BINAAN KHAS/.test(t)) return "Unit in complex";
    if (/KEDAI|PEJABAT|PRE WAR|SEBELUM PERANG/.test(t)) return "Shop / office";
    return null;
  }
  if (category === "INDUSTRI") {
    if (plot) return "Industrial land";
    if (/BERKEMBAR/.test(t)) return "Semi-D factory";
    if (/TERES/.test(t)) return "Terrace factory";
    if (/SESEBUAH|KILANG/.test(t)) return "Detached factory";
    return null;
  }
  return null;
}

/** Storeys written in the data's TYPE text, "(2) RUMAH TERES - TENGAH" -> "2". */
export function storeyOfDeal(type: string | null | undefined): string | null {
  const m = String(type ?? "").match(/^\((\d+(?:\.\d+)?)\)/);
  if (!m) return null;
  const n = Number(m[1]);
  if (n >= 4) return "4+";
  return String(n);
}

/** What a listing says about its kind of property. */
export type PriceListing = {
  category?: string | null;
  purpose?: string | null;
  property_type?: string | null;
  property_sub_type?: string | null;
  land_type?: string | null;
  title?: string | null;
  headline?: string | null;
};

const kindText = (l: PriceListing) => `${l.property_sub_type ?? ""} ${l.property_type ?? ""} ${l.land_type ?? ""} ${l.title ?? ""}`.toLowerCase();

export function groupOfListing(l: PriceListing): Group | null {
  const k = kindText(l);
  if (l.category === "Residential") {
    const low = /low.?cost/.test(k);
    if (/condo|apartment|flat|service|studio|soho|penthouse/.test(k)) return low ? "Low-cost flat" : "Condo / flat";
    if (low) return "Low-cost terrace";
    if (/semi/.test(k)) return "Semi-D";
    if (/bungalow|detached|villa|cluster/.test(k)) return "Detached";
    return "Terrace";
  }
  if (l.category === "Commercial") return /unit|complex|mall/.test(k) ? "Unit in complex" : "Shop / office";
  if (l.category === "Industrial") {
    if (/\bland\b|tanah/.test(k) && !/factory|kilang|warehouse/.test(k)) return "Industrial land";
    if (/semi/.test(k)) return "Semi-D factory";
    if (/terrace|teres/.test(k)) return "Terrace factory";
    if (/detached|bungalow|stand ?alone|warehouse|factory/.test(k)) return "Detached factory";
    return null;
  }
  return null;
}

/** Storeys from a listing's type text ("Double Storey Terrace" -> "2"), or null when it does not say. */
export function storeyOfListing(l: PriceListing): string | null {
  const k = kindText(l);
  if (/1\.5|one and a half|1 1\/2|1-1\/2/.test(k)) return "1.5";
  if (/single|1[- ]?storey|one storey/.test(k)) return "1";
  if (/double|2[- ]?storey|two storey|2 tingkat/.test(k)) return "2";
  if (/triple|3[- ]?storey|three storey/.test(k)) return "3";
  if (/4[- ]?storey|four storey/.test(k)) return "4+";
  return null;
}
