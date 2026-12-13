import "server-only";
import raw from "@/data/kintaPrices.json";
import { parseAreaSqft } from "./cobrokeMatch";
import { groupOfListing, storeyOfListing, type Group, type PriceListing } from "./kintaMatch";
import { findSchemes, type PriceData, type SchemeEntry, type SchemeHit } from "./kintaPrices";

/* Server only: the Kinta price file is read here, never sent to the browser as a whole. */

const data = raw as unknown as PriceData;

export const priceMeta = () => ({ from: data.from, to: data.to, built: data.built, schemes: Object.keys(data.schemes).length });
export const getScheme = (key: string): SchemeEntry | null => data.schemes[key] ?? null;
export { searchSchemes } from "./kintaPrices";
export const priceData = () => data;

export type PriceListingInput = PriceListing & {
  price?: number | string | null;
  built_up?: string | null;
  land_size?: string | null;
  area?: string | null;
  city?: string | null;
  title?: string | null;
  headline?: string | null;
};

export type PriceInit = {
  /** False when the check does not apply (rent listings, land, no price). */
  applies: boolean;
  why: string;
  asking: number | null;
  group: Group | null;
  storey: string | null;
  builtUpSqft: number | null;
  landSqft: number | null;
  place: string;
  hits: SchemeHit[];
  sure: boolean;
  selectedKey: string | null;
  entry: SchemeEntry | null;
  meta: ReturnType<typeof priceMeta>;
};

/** What the listing page needs to open the price check: the best taman match and its numbers. */
export function priceInit(l: PriceListingInput): PriceInit {
  const asking = Number(l.price);
  const group = groupOfListing(l);
  const place = [l.area, l.city].filter(Boolean).join(", ");
  const base = {
    asking: Number.isFinite(asking) && asking > 0 ? asking : null,
    group,
    storey: storeyOfListing(l),
    builtUpSqft: parseAreaSqft(l.built_up),
    landSqft: parseAreaSqft(l.land_size),
    place,
    hits: [] as SchemeHit[],
    sure: false,
    selectedKey: null as string | null,
    entry: null as SchemeEntry | null,
    meta: priceMeta(),
  };
  if (l.purpose === "For Rent") return { ...base, applies: false, why: "The price check uses registered sales, so it does not cover rent listings." };
  if (!base.asking) return { ...base, applies: false, why: "Add a price to this listing to run the price check." };
  if (l.category === "Land" || (!group && l.category !== "Industrial" && l.category !== "Commercial" && l.category !== "Residential")) {
    return { ...base, applies: false, why: "Land is not covered: plots differ too much in size and shape to compare." };
  }

  const { hits, sure } = findSchemes(data, [l.area, l.city, l.title, l.headline]);
  const selectedKey = hits[0] && (sure || hits[0].score >= 0.7) ? hits[0].key : null;
  return { ...base, applies: true, why: "", hits, sure, selectedKey, entry: selectedKey ? data.schemes[selectedKey] : null };
}
