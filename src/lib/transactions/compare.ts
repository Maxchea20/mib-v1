/*
|--------------------------------------------------------------------------
| COMPARABLE SALES (private CRM page)
|--------------------------------------------------------------------------
|
| Turns one listing into the checks used to find past sales that really
| compare with it: same township, same property type and storeys, land and
| built-up size within a tolerance, same tenure (or unknown), and a "same
| taman / same street" tier on top. The database function
| comparable_sales_base applies the checks; this file only reads the listing.
|
*/

export type ListingForCompare = {
  title?: string | null;
  headline?: string | null;
  address?: string | null;
  category?: string | null;
  property_type?: string | null;
  property_sub_type?: string | null;
  unit_type?: string | null;
  built_up?: string | number | null;
  land_size?: string | number | null;
  tenure?: string | null;
};

/** Square feet from the text people type: "1,400", "1400 sqft", "20 x 65 ft", "7.96 acres", "120 sqm". */
export function parseSqft(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const t = String(raw).toLowerCase().replace(/,/g, "").trim();
  if (!t) return null;
  const isMetric = /sq\.?\s*m(?![a-z])|sqm|m2|m²|square met|metre|meter/.test(t) && !/ft|feet/.test(t);
  const dim = /(\d+(?:\.\d+)?)\s*(?:ft|feet|m|')?\s*[x×*]\s*(\d+(?:\.\d+)?)/.exec(t);
  let v: number;
  if (dim) {
    v = parseFloat(dim[1]) * parseFloat(dim[2]);
    if (isMetric || /\d\s*m\s*[x×*]/.test(t)) v *= 10.7639;
  } else {
    const num = /(\d+(?:\.\d+)?)/.exec(t);
    if (!num) return null;
    v = parseFloat(num[1]);
    if (/acre|ekar|\bac\b/.test(t)) v *= 43560;
    else if (/hect|\bha\b/.test(t)) v *= 107639;
    else if (isMetric) v *= 10.7639;
  }
  return v > 0 && v < 50_000_000 ? Math.round(v * 100) / 100 : null;
}

/** Number of storeys named in a sub type ("2-storey Terraced House", "Double storey"). */
export function storeysFrom(...texts: (string | null | undefined)[]): number | null {
  const t = texts.filter(Boolean).join(" ").toLowerCase();
  const n = /(\d+(?:\.\d+)?)\s*[- ]?\s*(?:stor(?:e)?y|tingkat)/.exec(t);
  if (n) return parseFloat(n[1]);
  if (/single\s*stor|satu tingkat/.test(t)) return 1;
  if (/double\s*stor|dua tingkat/.test(t)) return 2;
  if (/triple\s*stor/.test(t)) return 3;
  return null;
}

/** Same short-form expansion as the database function norm_place. */
export function normPlace(text: string | null | undefined): string {
  const s = (text ?? "")
    .toUpperCase()
    .replace(/\bTMN\b/g, "TAMAN")
    .replace(/\bBDR\b/g, "BANDAR")
    .replace(/\bKAW\b/g, "KAWASAN")
    .replace(/\bJLN\b/g, "JALAN")
    .replace(/\bLRG\b/g, "LORONG")
    .replace(/\bBT\b/g, "BUKIT")
    .replace(/\bKG\b/g, "KAMPUNG")
    .replace(/\bSG\b/g, "SUNGAI")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
  return ` ${s} `;
}

/** The street named in a listing address ("Lebuh Perajurit 3"), normalised; null when there is none. */
export function streetFrom(address: string | null | undefined): string | null {
  const m = /\b(jalan|jln|lorong|lrg|lebuh|persiaran|laluan|lengkok|susur)\b\.?\s+[A-Za-z0-9 ./'-]{2,40}/i.exec(address ?? "");
  if (!m) return null;
  const cut = m[0].split(/[,;\n]/)[0];
  const s = normPlace(cut);
  return s.trim().length >= 8 ? s : null;
}

/** Freehold -> KEKAL, Leasehold -> PAJAKAN (the words used in the transaction records). */
export function tenureKey(tenure: string | null | undefined): "KEKAL" | "PAJAKAN" | null {
  const t = (tenure ?? "").toLowerCase();
  if (t.includes("free")) return "KEKAL";
  if (t.includes("lease")) return "PAJAKAN";
  return null;
}

type TypeRule = { label: string; regex: string | null; strata: boolean };

/** Which transaction property types compare with this listing. */
export function typeRule(l: ListingForCompare): TypeRule {
  const sub = `${l.property_sub_type ?? ""} ${l.property_type ?? ""}`.toLowerCase();
  const corner = /corner|end/i.test(l.unit_type ?? "");
  const cat = (l.category ?? "").toLowerCase();

  if (cat === "land") return { label: "Land", regex: null, strata: false };

  const houseWords = /house|bungalow|villa|condo|apartment|flat|town|cluster|semi|terrace|link/.test(sub);
  if (cat === "residential" || (!cat && houseWords)) {
    if (/condo|apartment|serviced|kondo|pangsapuri/.test(sub)) return { label: "Condominium / apartment", regex: "KONDOMINIUM|PANGSAPURI", strata: true };
    if (/flat/.test(sub)) return { label: "Flat", regex: "PANGSA", strata: true };
    if (/town ?house/.test(sub)) return { label: "Town house", regex: "TOWN HOUSE", strata: true };
    if (/cluster/.test(sub)) return { label: "Cluster house", regex: "KELOMPOK|KLUSTER", strata: false };
    if (/semi/.test(sub)) return { label: "Semi-detached house", regex: "RUMAH BERKEMBAR", strata: false };
    if (/bungalow|villa|detached/.test(sub)) return { label: "Bungalow / detached house", regex: "RUMAH SESEBUAH", strata: false };
    if (/terrace|link/.test(sub))
      return corner
        ? { label: "Corner / end terrace house", regex: "RUMAH TERES\\s*-\\s*(HUJUNG|TEPI)", strata: false }
        : { label: "Intermediate terrace house", regex: "RUMAH TERES\\s*-\\s*TENGAH", strata: false };
  }

  if (cat === "commercial" || (!cat && /shop|office/.test(sub))) return { label: "Shop / office", regex: "KEDAI|PEJABAT", strata: false };

  if (cat === "industrial" || (!cat && /factory|warehouse|industrial/.test(sub))) {
    if (/semi/.test(sub)) return { label: "Semi-detached factory", regex: "KILANG BERKEMBAR", strata: false };
    if (/detached/.test(sub)) return { label: "Detached factory", regex: "KILANG SESEBUAH", strata: false };
    if (/terrace/.test(sub)) return { label: "Terrace factory", regex: "KILANG TERES", strata: false };
    if (/factory|warehouse/.test(sub)) return { label: "Factory / warehouse", regex: "KILANG|GUDANG", strata: false };
    return { label: "Industrial", regex: null, strata: false };
  }
  return { label: "Any type", regex: null, strata: false };
}

/** Land and built-up tolerance (as a fraction) by listing category. */
export function tolerances(category: string | null | undefined): { land: number; builtUp: number } {
  switch ((category ?? "").toLowerCase()) {
    case "commercial":
      return { land: 0.2, builtUp: 0.2 };
    case "industrial":
    case "land":
      return { land: 0.25, builtUp: 0.25 };
    default:
      return { land: 0.15, builtUp: 0.2 };
  }
}

export type CompareSummary = {
  typeLabel: string;
  typeKnown: boolean;
  storeys: number | null;
  land: number | null;
  builtUp: number | null;
  landRange: [number, number] | null;
  builtUpRange: [number, number] | null;
  tolLand: number;
  tolBuiltUp: number;
  tenure: "KEKAL" | "PAJAKAN" | null;
  street: boolean;
  /** true when the listing has no usable size, so the match relies on type alone */
  weak: boolean;
};

/** Everything the card needs: the database call arguments and a plain-words summary of the checks. */
export function buildCompare(l: ListingForCompare, township: string, categories: string[] | null) {
  const rule = typeRule(l);
  const tol = tolerances(l.category);
  const isLand = (l.category ?? "").toLowerCase() === "land";
  const land = rule.strata ? null : parseSqft(l.land_size);
  const builtUp = isLand ? null : parseSqft(l.built_up);
  const storeys = rule.strata || isLand ? null : storeysFrom(l.property_sub_type, l.property_type);
  const tenure = tenureKey(l.tenure);
  const street = streetFrom(l.address);
  const text = normPlace([l.title, l.headline, l.address].filter(Boolean).join(" "));

  const args = {
    p_township: township,
    p_categories: categories,
    p_type_regex: rule.regex,
    p_storeys: storeys,
    p_land: land,
    p_bu: builtUp,
    p_land_tol: tol.land,
    p_bu_tol: tol.builtUp,
    p_tenure: tenure,
    p_text: text.trim() ? text : null,
    p_street: street,
  };

  const range = (v: number | null, t: number): [number, number] | null =>
    v ? [Math.round(v * (1 - t)), Math.round(v * (1 + t))] : null;

  const summary: CompareSummary = {
    typeLabel: rule.label,
    typeKnown: rule.regex !== null || isLand,
    storeys,
    land,
    builtUp,
    landRange: range(land, tol.land),
    builtUpRange: range(builtUp, tol.builtUp),
    tolLand: tol.land,
    tolBuiltUp: tol.builtUp,
    tenure,
    street: street !== null,
    weak: !land && !builtUp,
  };
  return { args, summary };
}
