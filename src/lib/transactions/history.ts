/*
|--------------------------------------------------------------------------
| PAST SALES ON A LISTING (private CRM page)
|--------------------------------------------------------------------------
|
| Small pure helpers for the "Past sales" card on each listing: which
| transaction categories belong to a listing category, safe text for a
| database "like" filter, and money / percent wording. No names and no
| addresses are ever shown on the listing card.
|
*/

/** Listing category -> categories used in the transaction records. null = any. */
export function categoriesFor(category: string | null | undefined): string[] | null {
  switch ((category ?? "").trim().toLowerCase()) {
    case "residential":
      return ["KEDIAMAN"];
    case "commercial":
      return ["PERDAGANGAN"];
    case "industrial":
      return ["INDUSTRI", "PERINDUSTRIAN"];
    case "land":
      return ["PERTANIAN", "PEMBANGUNAN"];
    default:
      return null;
  }
}

/** Escape the characters that act as wildcards in ilike, so a place name is matched literally. */
export function likeEscape(v: string): string {
  return v.replace(/[\\%_]/g, "\\$&");
}

/** "RM 275,000" from a number; "-" when missing. */
export function rm(n: number | string | null | undefined): string {
  const v = typeof n === "string" ? Number(n) : n;
  if (v === null || v === undefined || !Number.isFinite(v) || v <= 0) return "-";
  return `RM ${Math.round(v).toLocaleString("en-MY")}`;
}

/** Asking price against the typical recent sale: "12% above", "8% below", "about the same". null when not comparable. */
export function askingVsTypical(asking: number | null | undefined, typical: number | null | undefined): string | null {
  if (!asking || !typical || asking <= 0 || typical <= 0) return null;
  const pct = Math.round(((asking - typical) / typical) * 100);
  if (Math.abs(pct) < 3) return "about the same as";
  return pct > 0 ? `${pct}% above` : `${Math.abs(pct)}% below`;
}

/** Only compare for sale listings; rent prices are not comparable with sale prices. */
export function isSale(purpose: string | null | undefined): boolean {
  return /sale/i.test(purpose ?? "");
}
