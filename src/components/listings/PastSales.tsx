import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { askingVsTypical, categoriesFor, isSale, likeEscape, rm } from "@/lib/transactions/history";
import { plain } from "@/lib/transactions/search";

/*
|--------------------------------------------------------------------------
| PAST SALES (listing record history)
|--------------------------------------------------------------------------
|
| Shows what has sold before in this listing's township, from the private
| Perak transaction records. The township is matched by the listing's Area
| (the place_aliases table covers other spellings of the same place).
| Private page only. Prices, dates and property details are shown;
| vendor and purchaser names and street addresses are not.
|
*/

type Props = {
  listing: {
    area?: string | null;
    state?: string | null;
    category?: string | null;
    purpose?: string | null;
    price?: number | string | null;
  };
};

type Sale = {
  id: number;
  txn_date: string | null;
  price_rm: string | null;
  scheme: string | null;
  type: string | null;
  tenure: string | null;
  land_area_sf: string | null;
  bu_area_sf: string | null;
};

type Stats = {
  n_all: number;
  median_all: number | null;
  n_recent: number;
  p25_recent: number | null;
  median_recent: number | null;
  p75_recent: number | null;
  first_date: string | null;
  last_date: string | null;
  since_date: string | null;
};

const card = "bg-white border rounded-xl shadow-sm p-4 sm:p-6";

export default async function PastSales({ listing }: Props) {
  const area = (listing.area ?? "").trim();
  if (listing.state && listing.state !== "Perak") return null;

  if (!area) {
    return (
      <div className={card}>
        <h2 className="text-xl sm:text-2xl font-bold text-stone-900 mb-2">Past sales</h2>
        <p className="text-sm text-stone-600">Add the Area (township) to this listing to see past sales nearby.</p>
      </div>
    );
  }

  const supabase = await createClient();
  const wanted = likeEscape(area);

  // Other spellings of the same place first, then the township name as written.
  const { data: alias } = await supabase
    .from("place_aliases")
    .select("canonical_township")
    .ilike("alias_township", wanted)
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
  const { data: statsRows } = await supabase.rpc("township_sales_stats", { p_township: township, p_categories: cats });
  const stats = (statsRows?.[0] ?? null) as Stats | null;

  let recentQuery = supabase
    .from("ipoh_transactions")
    .select("id, txn_date, price_rm, scheme, type, tenure, land_area_sf, bu_area_sf")
    .eq("listing_township", township)
    .gte("price_num", 10000);
  if (cats) recentQuery = recentQuery.in("category", cats);
  const { data: sales } = await recentQuery.order("txn_date", { ascending: false }).order("id", { ascending: false }).limit(8);
  const rows = (sales ?? []) as Sale[];

  const asking = listing.price === null || listing.price === undefined ? null : Number(listing.price);
  const typical = stats?.median_recent === null || stats?.median_recent === undefined ? null : Number(stats.median_recent);
  const gap = isSale(listing.purpose) ? askingVsTypical(asking, typical) : null;

  const link = new URLSearchParams({ township });
  if (cats && cats.length === 1) link.set("category", cats[0]);

  if (!stats || stats.n_all === 0) {
    return (
      <div className={card}>
        <h2 className="text-xl sm:text-2xl font-bold text-stone-900 mb-2">Past sales in {township}</h2>
        <p className="text-sm text-stone-600">
          No priced {listing.category ? listing.category.toLowerCase() : ""} sales on record for this township.
        </p>
        <Link href={`/transactions?${link.toString()}`} className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-[var(--copper)]">
          Open in Transactions
        </Link>
      </div>
    );
  }

  return (
    <div className={card}>
      <h2 className="text-xl sm:text-2xl font-bold text-stone-900">Past sales in {township}</h2>
      <p className="mt-1 mb-4 text-xs sm:text-sm text-stone-500">
        {listing.category ?? "All"} sales from the Perak records (to {stats.last_date ?? "-"}). Prices under RM 10,000 are ignored.
        Names and addresses are not shown here.
      </p>

      <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
        <Stat label="Sales on record" value={stats.n_all.toLocaleString("en-MY")} />
        <Stat label={`Typical price, since ${stats.since_date?.slice(0, 4) ?? "-"}`} value={rm(typical)} />
        <Stat label="Middle half of sales" value={`${rm(stats.p25_recent)} to ${rm(stats.p75_recent)}`} small />
        <Stat label="Latest sale" value={stats.last_date ?? "-"} />
      </div>

      {stats.n_recent < 10 && (
        <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
          Only {stats.n_recent} sales in the last 5 years, so treat the typical price with care.
        </p>
      )}
      {gap && asking ? (
        <p className="mt-3 text-sm text-stone-800">
          Asking price {rm(asking)} is <span className="font-semibold">{gap}</span> the typical recent sale. Sizes and conditions
          differ, so use it as a guide only.
        </p>
      ) : null}

      <h3 className="mt-5 mb-2 text-sm font-semibold text-stone-900">Latest sales</h3>
      <ul className="divide-y divide-stone-100 rounded-lg border border-stone-200">
        {rows.map((s) => (
          <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-3 py-2 text-sm">
            <span className="font-semibold text-stone-900">{rm(s.price_rm?.replace(/,/g, ""))}</span>
            <span className="text-xs text-stone-600">{s.txn_date ?? "-"}</span>
            <span className="w-full text-xs text-stone-700 sm:w-auto sm:flex-1">
              {[plain(s.scheme), plain(s.type), plain(s.tenure)].filter((x) => x !== "-").join(" · ") || "-"}
              {" · "}Land {plain(s.land_area_sf)} / Built-up {plain(s.bu_area_sf)} sf
            </span>
          </li>
        ))}
      </ul>

      <Link href={`/transactions?${link.toString()}`} className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-[var(--copper)]">
        See all in Transactions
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
