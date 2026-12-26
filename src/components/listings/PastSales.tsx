import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { buildCompare, type ListingForCompare } from "@/lib/transactions/compare";
import { askingVsTypical, categoriesFor, isSale, likeEscape, rm } from "@/lib/transactions/history";
import { plain } from "@/lib/transactions/search";

/*
|--------------------------------------------------------------------------
| PAST SALES (listing record history) - comparable sales only
|--------------------------------------------------------------------------
|
| Finds past sales that really compare with this listing: same township,
| same property type and storeys, land and built-up size within a
| tolerance, same tenure (or unknown). Sales in the same taman or on the
| same street rank first. The checks are written out on the card so the
| matching can be read and trusted.
|
| Private page only. Prices, dates and property details are shown; vendor
| and purchaser names and street addresses are not.
|
*/

type Listing = ListingForCompare & {
  area?: string | null;
  state?: string | null;
  purpose?: string | null;
  price?: number | string | null;
};

type Comp = {
  id: number;
  txn_date: string | null;
  price_num: number | string | null;
  scheme: string | null;
  type: string | null;
  tenure: string | null;
  land_sf: number | string | null;
  bu_sf: number | string | null;
  taman_ok: boolean;
  street_ok: boolean;
  tier: number;
};

type CompStats = {
  n_total: number;
  n_strong: number;
  p25_strong: number | null;
  median_strong: number | null;
  p75_strong: number | null;
  n_all: number;
  p25_all: number | null;
  median_all: number | null;
  p75_all: number | null;
  last_date: string | null;
  since_date: string | null;
};

const card = "bg-white border rounded-xl shadow-sm p-4 sm:p-6";
const num = (v: number | string | null | undefined) => (v === null || v === undefined ? null : Number(v));
const sf = (v: number | string | null | undefined) => {
  const n = num(v);
  return n && n > 0 ? `${Math.round(n).toLocaleString("en-MY")} sf` : "-";
};

export default async function PastSales({ listing }: { listing: Listing }) {
  const area = (listing.area ?? "").trim();
  if (listing.state && listing.state !== "Perak") return null;

  if (!area) {
    return (
      <div className={card}>
        <h2 className="text-xl sm:text-2xl font-bold text-stone-900 mb-2">Past sales</h2>
        <p className="text-sm text-stone-600">Add the Area (township) to this listing to see comparable past sales.</p>
      </div>
    );
  }

  const supabase = await createClient();

  // Other spellings of the same place first, then the township name as written.
  const { data: alias } = await supabase
    .from("place_aliases")
    .select("canonical_township")
    .ilike("alias_township", likeEscape(area))
    .limit(1);
  const lookup = alias?.[0]?.canonical_township ?? area;
  const { data: found } = await supabase
    .from("ipoh_transactions")
    .select("listing_township")
    .ilike("listing_township", likeEscape(lookup))
    .limit(1);
  const township: string | null = found?.[0]?.listing_township ?? null;

  if (!township) {
    return (
      <div className={card}>
        <h2 className="text-xl sm:text-2xl font-bold text-stone-900 mb-2">Past sales</h2>
        <p className="text-sm text-stone-600">
          No past sales are matched to &quot;{area}&quot; yet. Its place name has not been linked to the transaction records.
        </p>
      </div>
    );
  }

  const cats = categoriesFor(listing.category);
  const { args, summary } = buildCompare(listing, township, cats);
  const [{ data: statsData }, { data: rowsData }, { data: townData }] = await Promise.all([
    supabase.rpc("comparable_sales_stats", args),
    supabase.rpc("comparable_sales_rows", { ...args, p_limit: 8 }),
    supabase.rpc("township_sales_stats", { p_township: township, p_categories: cats }),
  ]);
  const stats = (statsData?.[0] ?? null) as CompStats | null;
  const rows = (rowsData ?? []) as Comp[];
  const town = townData?.[0] as { n_all: number; median_recent: number | null } | undefined;

  const nTotal = stats?.n_total ?? 0;
  const useStrong = (stats?.n_strong ?? 0) >= 5;
  const nRecent = useStrong ? stats?.n_strong ?? 0 : stats?.n_all ?? 0;
  const p25 = num(useStrong ? stats?.p25_strong : stats?.p25_all);
  const med = num(useStrong ? stats?.median_strong : stats?.median_all);
  const p75 = num(useStrong ? stats?.p75_strong : stats?.p75_all);

  const asking = listing.price === null || listing.price === undefined ? null : Number(listing.price);
  const gap = med && nRecent >= 5 && isSale(listing.purpose) ? askingVsTypical(asking, med) : null;

  const link = new URLSearchParams({ township });
  if (cats && cats.length === 1) link.set("category", cats[0]);
  const fmt = (n: number) => n.toLocaleString("en-MY");

  return (
    <div className={card}>
      <h2 className="text-xl sm:text-2xl font-bold text-stone-900">Comparable past sales in {township}</h2>

      {/* The checks, in plain words */}
      <div className="mt-2 mb-4 rounded-lg bg-stone-50 p-3 text-xs sm:text-sm text-stone-700">
        <p className="font-semibold text-stone-900">What counts as comparable</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-5">
          <li>Same township: {township}</li>
          <li>
            Type: {summary.typeLabel}
            {summary.storeys ? `, ${summary.storeys} storey` : ""}
            {!summary.typeKnown ? " (this listing's type is not set, so any type is accepted)" : ""}
          </li>
          <li>
            Land size: {summary.landRange ? `${fmt(summary.landRange[0])} to ${fmt(summary.landRange[1])} sf (this listing ${fmt(summary.land ?? 0)} sf, plus or minus ${Math.round(summary.tolLand * 100)}%)` : "not checked (this listing has no land size)"}
          </li>
          <li>
            Built-up: {summary.builtUpRange ? `${fmt(summary.builtUpRange[0])} to ${fmt(summary.builtUpRange[1])} sf (this listing ${fmt(summary.builtUp ?? 0)} sf, plus or minus ${Math.round(summary.tolBuiltUp * 100)}%)` : "not checked (this listing has no built-up size)"}
          </li>
          <li>
            Tenure: {summary.tenure === "KEKAL" ? "freehold" : summary.tenure === "PAJAKAN" ? "leasehold" : "not checked"}
            {summary.tenure ? " (sales with no tenure recorded are kept)" : ""}
          </li>
          <li>Ranked first: same taman or same street{summary.street ? "" : " (this listing has no street in its address)"}</li>
          <li>Prices under RM 10,000 are ignored. Names and addresses are not shown here.</li>
        </ul>
      </div>

      {summary.weak && (
        <p className="mb-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
          This listing has no usable land or built-up size, so the match uses type and township only and is much looser. Add the sizes to
          this listing for an accurate comparison.
        </p>
      )}

      {nTotal === 0 ? (
        <div className="text-sm text-stone-700">
          <p className="font-semibold">No past sale passes all the checks.</p>
          <p className="mt-1 text-stone-600">
            That can mean the township has no similar property on record, or the sizes in this listing look unusual. Compared with every{" "}
            {listing.category ? listing.category.toLowerCase() : ""} sale in {township}: {town ? `${town.n_all.toLocaleString("en-MY")} sales, typical ${rm(num(town.median_recent))} since ${stats?.since_date?.slice(0, 4) ?? "2019"}` : "no data"}.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
            <Stat label="Comparable sales, all years" value={fmt(nTotal)} />
            <Stat label={`Typical price, since ${stats?.since_date?.slice(0, 4) ?? "-"}`} value={nRecent ? rm(med) : "-"} />
            <Stat label="Middle half of sales" value={nRecent ? `${rm(p25)} to ${rm(p75)}` : "-"} small />
            <Stat label="Latest comparable sale" value={stats?.last_date ?? "-"} />
          </div>
          <p className="mt-2 text-xs text-stone-500">
            {nRecent === 0
              ? "No comparable sale in the last 5 years."
              : `Based on ${fmt(nRecent)} comparable ${useStrong ? "sales in the same taman or street" : "sales"} in the last 5 years.`}
          </p>
          {nRecent > 0 && nRecent < 5 && (
            <p className="mt-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
              Only {nRecent} comparable {nRecent === 1 ? "sale" : "sales"} in the last 5 years, too few for a reliable typical price. Read the individual sales below.
            </p>
          )}
          {gap && asking ? (
            <p className="mt-3 text-sm text-stone-800">
              Asking price {rm(asking)} is <span className="font-semibold">{gap}</span> the typical comparable sale. Use it as a guide only.
            </p>
          ) : null}

          <h3 className="mt-5 mb-2 text-sm font-semibold text-stone-900">Best matches</h3>
          <ul className="divide-y divide-stone-100 rounded-lg border border-stone-200">
            {rows.map((s) => (
              <li key={s.id} className="px-3 py-2 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <span className="font-semibold text-stone-900">{rm(num(s.price_num))}</span>
                  <span className="text-xs text-stone-600">{s.txn_date ?? "-"}</span>
                </div>
                <p className="text-xs text-stone-700">
                  {[plain(s.scheme), plain(s.type), plain(s.tenure)].filter((x) => x !== "-").join(" · ") || "-"}
                </p>
                <p className="text-xs text-stone-600">
                  Land {sf(s.land_sf)}
                  {summary.land ? ` (listing ${fmt(summary.land)})` : ""} · Built-up {sf(s.bu_sf)}
                  {summary.builtUp ? ` (listing ${fmt(summary.builtUp)})` : ""}
                  {s.taman_ok ? " · same taman" : ""}
                  {s.street_ok ? " · same street" : ""}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}

      <Link href={`/transactions?${link.toString()}`} className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-[var(--copper)]">
        See every sale in {township}
      </Link>
    </div>
  );
}

function Stat({ label, value, small }: { label: string; value: string; small?: boolean }) {
  return (
    <div>
      <p className="text-xs sm:text-sm text-stone-500">{label}</p>
      <p className={`${small ? "text-sm sm:text-base" : "text-base sm:text-lg"} font-semibold text-stone-900 break-words`}>{value}</p>
    </div>
  );
}
