import { BRAND } from "./brand";
import { fill, pathFor, t, type Lang } from "./i18n";
import type { PublicListing, PublicPhoto } from "./data";
import { AREA_UNIT } from "./localize";

const COVER_TYPE: Record<string, string> = {
  Residential: "Front House",
  Commercial: "Shop Front",
  Industrial: "Factory Front",
  Land: "Front View",
};

export function formatPrice(
  listing: Pick<PublicListing, "price" | "purpose">,
  lang: Lang
): string {
  if (listing.price === null || listing.price === undefined) return "";
  const amount = `RM ${Number(listing.price).toLocaleString("en-MY")}`;
  return listing.purpose === "For Rent"
    ? `${amount} ${t(lang).perMonth}`
    : amount;
}

export function locationLine(
  listing: Pick<PublicListing, "area" | "city" | "state">
): string {
  const parts: string[] = [];
  for (const raw of [listing.area, listing.city, listing.state]) {
    const v = (raw ?? "").trim();
    if (v && !parts.some((p) => p.toLowerCase() === v.toLowerCase())) {
      parts.push(v);
    }
  }
  return parts.join(", ");
}

export function sortPhotos(
  listing: Pick<PublicListing, "category">,
  photos: PublicPhoto[]
): PublicPhoto[] {
  const cover = COVER_TYPE[listing.category ?? ""] ?? "Front House";
  return photos
    .filter((p) => Boolean(p.image_url))
    .sort((a, b) => {
      if (a.photo_type === cover && b.photo_type !== cover) return -1;
      if (b.photo_type === cover && a.photo_type !== cover) return 1;
      return a.id - b.id;
    });
}

export function listingUrl(id: number, lang: Lang = "en"): string {
  return `${BRAND.siteUrl}${pathFor(lang, `/listing/${id}`)}`;
}

export function whatsappMessage(listing: PublicListing, lang: Lang): string {
  return fill(t(lang).waMessage, {
    title: listing.title ?? "",
    price: formatPrice(listing, lang),
    url: listingUrl(listing.id, lang),
  });
}

export function whatsappUrl(message: string): string {
  return `https://wa.me/${BRAND.whatsapp}?text=${encodeURIComponent(message)}`;
}

export function titleCase(value: string | null | undefined): string {
  return (value ?? "").replace(/_/g, " ").trim();
}

const UNITS: Record<"ms" | "zh", { sqft: string; sqm: string; acre: string }> = {
  ms: { sqft: "kps", sqm: "m²", acre: "ekar" },
  zh: { sqft: "平方英尺", sqm: "平方米", acre: "英亩" },
};

/** The units in a size ("sqft", "acres") in the visitor's language. The number is not changed. */
export function unitsIn(value: string, lang: Lang): string {
  if (lang === "en") return value;
  const u = UNITS[lang];
  return value
    .replace(/\bsq\.?\s?ft\.?\b|\bsqft\b/gi, u.sqft)
    .replace(/\bsq\.?\s?m(?:eters?)?\b|\bsqm\b/gi, u.sqm)
    .replace(/\bacres?\b/gi, u.acre);
}

/** "21700" -> "21,700 sqft" (kps / 平方英尺 in BM / Chinese). Text that already has a unit keeps it, translated. */
export function sizeText(value: string | null | undefined, lang: Lang = "en"): string | null {
  const v = (value ?? "").trim();
  if (!v) return null;
  if (/^[\d,.\s]+$/.test(v)) {
    const n = Number(v.replace(/[,\s]/g, ""));
    if (Number.isFinite(n)) return `${n.toLocaleString("en-MY")} ${AREA_UNIT[lang]}`;
  }
  return unitsIn(v, lang);
}
