export const dynamic = "force-dynamic";

import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { likeEscape } from "@/lib/transactions/history";
import {
  CATEGORIES,
  DISTRICTS,
  PAGE_SIZE,
  SORTS,
  maskIc,
  money,
  parseFilters,
  plain,
  toQuery,
} from "@/lib/transactions/search";

export const metadata = { title: "Transactions" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

type Row = {
  id: number;
  txn_date: string | null;
  price_rm: string | null;
  district: string | null;
  listing_township: string | null;
  mukim_town: string | null;
  scheme: string | null;
  address: string | null;
  category: string | null;
  type: string | null;
  tenure: string | null;
  land_area_sf: string | null;
  bu_area_sf: string | null;
  vendor: string | null;
  purchaser: string | null;
};

const COLUMNS =
  "id, txn_date, price_rm, district, listing_township, mukim_town, scheme, address, category, type, tenure, land_area_sf, bu_area_sf, vendor, purchaser";

const input = "min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 text-sm text-stone-900";

export default async function TransactionsPage({ searchParams }: Props) {
  const f = parseFilters(await searchParams);
  const supabase = await createClient();

  let query = supabase.from("ipoh_transactions").select(COLUMNS, { count: "exact" });

  if (f.q) {
    query = query.or(`scheme.ilike.%${f.q}%,address.ilike.%${f.q}%,mukim_town.ilike.%${f.q}%`);
  }
  if (f.name) {
    query = query.or(`vendor.ilike.%${f.name}%,purchaser.ilike.%${f.name}%`);
  }
  if (f.township) query = query.ilike("listing_township", likeEscape(f.township));
  if (f.district) query = query.eq("district", f.district);
  if (f.category) query = query.eq("category", f.category);
  if (f.minPrice !== null) query = query.gte("price_num", f.minPrice);
  if (f.maxPrice !== null) query = query.lte("price_num", f.maxPrice);
  if (f.withPrice) query = query.gt("price_num", 0);
  if (f.fromYear !== null) query = query.gte("txn_date", `${f.fromYear}-01-01`);
  if (f.toYear !== null) query = query.lte("txn_date", `${f.toYear}-12-31`);

  if (f.sort === "oldest") query = query.order("txn_date", { ascending: true });
  else if (f.sort === "priceHigh") query = query.order("price_num", { ascending: false, nullsFirst: false });
  else if (f.sort === "priceLow") query = query.gt("price_num", 0).order("price_num", { ascending: true });
  else query = query.order("txn_date", { ascending: false });
  query = query.order("id", { ascending: false });

  const from = (f.page - 1) * PAGE_SIZE;
  const { data, count, error } = await query.range(from, from + PAGE_SIZE - 1);
  const rows = (data ?? []) as Row[];
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-7xl p-4 sm:p-6">
      <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl">Transactions</h1>
      <p className="mt-1 text-sm text-stone-600">
        Perak property sales, 1955 to March 2024. Private: names are shown here only, never on the public website.
      </p>

      <form method="get" className="mt-5 grid gap-3 rounded-2xl border border-stone-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-xs font-semibold text-stone-600 sm:col-span-2">
          Scheme, street or town
          <input name="q" defaultValue={f.q} placeholder="e.g. Taman Ipoh Jaya" className={`${input} mt-1`} />
        </label>
        <label className="text-xs font-semibold text-stone-600 sm:col-span-2">
          Vendor or purchaser name
          <input name="name" defaultValue={f.name} placeholder="Name or company" className={`${input} mt-1`} />
        </label>
        <label className="text-xs font-semibold text-stone-600 sm:col-span-2">
          My township (from my listings)
          <input name="township" defaultValue={f.township} placeholder="e.g. Bercham" className={`${input} mt-1`} />
        </label>
        <label className="text-xs font-semibold text-stone-600">
          District
          <select name="district" defaultValue={f.district} className={`${input} mt-1`}>
            <option value="">All districts</option>
            {DISTRICTS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-stone-600">
          Category
          <select name="category" defaultValue={f.category} className={`${input} mt-1`}>
            <option value="">All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-stone-600">
          Price from (RM)
          <input name="minPrice" inputMode="numeric" defaultValue={f.minPrice ?? ""} className={`${input} mt-1`} />
        </label>
        <label className="text-xs font-semibold text-stone-600">
          Price to (RM)
          <input name="maxPrice" inputMode="numeric" defaultValue={f.maxPrice ?? ""} className={`${input} mt-1`} />
        </label>
        <label className="text-xs font-semibold text-stone-600">
          From year
          <input name="fromYear" inputMode="numeric" defaultValue={f.fromYear ?? ""} placeholder="2015" className={`${input} mt-1`} />
        </label>
        <label className="text-xs font-semibold text-stone-600">
          To year
          <input name="toYear" inputMode="numeric" defaultValue={f.toYear ?? ""} placeholder="2024" className={`${input} mt-1`} />
        </label>
        <label className="text-xs font-semibold text-stone-600">
          Sort
          <select name="sort" defaultValue={f.sort} className={`${input} mt-1`}>
            {Object.entries(SORTS).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
        </label>
        <label className="flex min-h-11 items-center gap-2 self-end text-sm text-stone-800">
          <input type="checkbox" name="withPrice" value="1" defaultChecked={f.withPrice} className="h-5 w-5" />
          Only rows with a price
        </label>
        <div className="flex gap-2 sm:col-span-2 lg:col-span-4">
          <button type="submit" className="min-h-11 rounded-lg bg-stone-900 px-6 text-sm font-semibold text-white">
            Search
          </button>
          <Link href="/transactions" className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 px-5 text-sm font-semibold text-stone-800">
            Clear
          </Link>
        </div>
      </form>

      {error ? (
        <p className="mt-6 rounded-lg bg-red-50 p-4 text-sm text-red-800">The search did not run. Try again, or narrow it down.</p>
      ) : (
        <p className="mt-5 text-sm text-stone-700">
          {total.toLocaleString("en-MY")} {total === 1 ? "transaction" : "transactions"}
          {total > 0 ? `, page ${f.page} of ${pages.toLocaleString("en-MY")}` : ""}
        </p>
      )}

      {/* Phone: one card per sale */}
      <ul className="mt-3 space-y-3 md:hidden">
        {rows.map((r) => (
          <li key={r.id} className="rounded-xl border border-stone-200 bg-white p-4">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-lg font-bold text-stone-900">{money(r.price_rm)}</p>
              <p className="text-xs text-stone-600">{r.txn_date ?? "-"}</p>
            </div>
            <p className="mt-1 text-sm font-semibold text-stone-800">{plain(r.scheme)}</p>
            <p className="text-sm text-stone-600">{plain(r.address)}</p>
            {r.listing_township && <p className="mt-1 text-xs font-semibold text-[var(--copper)]">{r.listing_township}</p>}
            <p className="mt-1 text-xs text-stone-600">
              {[plain(r.mukim_town), plain(r.district), plain(r.category), plain(r.type), plain(r.tenure)].filter((x) => x !== "-").join(" · ")}
            </p>
            <p className="mt-1 text-xs text-stone-600">
              Land {plain(r.land_area_sf)} sf · Built-up {plain(r.bu_area_sf)} sf
            </p>
            <p className="mt-2 text-xs text-stone-700">
              <span className="font-semibold">Vendor:</span> {maskIc(r.vendor) || "-"}
            </p>
            <p className="text-xs text-stone-700">
              <span className="font-semibold">Purchaser:</span> {maskIc(r.purchaser) || "-"}
            </p>
          </li>
        ))}
      </ul>

      {/* Desktop: table */}
      <div className="mt-3 hidden overflow-x-auto rounded-xl border border-stone-200 bg-white md:block">
        <table className="w-full text-left text-sm">
          <thead className="bg-stone-100 text-xs uppercase tracking-wide text-stone-600">
            <tr>
              <th className="px-3 py-2">Date</th>
              <th className="px-3 py-2">Price</th>
              <th className="px-3 py-2">Scheme / address</th>
              <th className="px-3 py-2">Town, district</th>
              <th className="px-3 py-2">Type</th>
              <th className="px-3 py-2">Land / built-up (sf)</th>
              <th className="px-3 py-2">Vendor</th>
              <th className="px-3 py-2">Purchaser</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100 text-stone-900">
            {rows.map((r) => (
              <tr key={r.id} className="align-top">
                <td className="whitespace-nowrap px-3 py-2">{r.txn_date ?? "-"}</td>
                <td className="whitespace-nowrap px-3 py-2 font-semibold">{money(r.price_rm)}</td>
                <td className="px-3 py-2">
                  <span className="font-semibold">{plain(r.scheme)}</span>
                  <br />
                  <span className="text-stone-600">{plain(r.address)}</span>
                  {r.listing_township && (<><br /><span className="text-xs font-semibold text-[var(--copper)]">{r.listing_township}</span></>)}
                </td>
                <td className="px-3 py-2">{[plain(r.mukim_town), plain(r.district)].filter((x) => x !== "-").join(", ") || "-"}</td>
                <td className="px-3 py-2">
                  {[plain(r.category), plain(r.type), plain(r.tenure)].filter((x) => x !== "-").join(" · ") || "-"}
                </td>
                <td className="whitespace-nowrap px-3 py-2">
                  {plain(r.land_area_sf)} / {plain(r.bu_area_sf)}
                </td>
                <td className="px-3 py-2">{maskIc(r.vendor) || "-"}</td>
                <td className="px-3 py-2">{maskIc(r.purchaser) || "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!error && total === 0 && (
        <p className="mt-6 rounded-lg bg-stone-100 p-4 text-sm text-stone-700">Nothing matches. Try fewer filters.</p>
      )}

      {pages > 1 && (
        <nav className="mt-5 flex items-center justify-between gap-3">
          {f.page > 1 ? (
            <Link href={`/transactions${toQuery(f, f.page - 1)}`} className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 bg-white px-5 text-sm font-semibold text-stone-800">
              Previous
            </Link>
          ) : (
            <span />
          )}
          {f.page < pages ? (
            <Link href={`/transactions${toQuery(f, f.page + 1)}`} className="inline-flex min-h-11 items-center rounded-lg bg-stone-900 px-5 text-sm font-semibold text-white">
              Next
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </div>
  );
}
