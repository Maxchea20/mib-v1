"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BEDS, parseCriteria, RENT_PRICES, SALE_PRICES, searchHref, SIZES, SORTS, type Criteria, type Place } from "@/site/search";
import type { SearchWords } from "@/site/searchText";

export type TypeGroup = { category: string; all: string; types: { name: string; label: string }[] };

type Props = {
  base: string;
  criteria: Criteria;
  words: SearchWords;
  labels: { looking: string; any: string; buy: string; rent: string; type: string; anyType: string; search: string };
  typeGroups: TypeGroup[];
  towns: Place[];
  areas: Place[];
};

const field = "h-12 w-full min-w-0 rounded-[10px] border border-[var(--mp-line-strong)] bg-[var(--mp-paper)] px-3 text-base text-[var(--mp-ink)] [color-scheme:dark]";
const labelBox = "flex min-w-0 flex-col gap-1.5 text-[13px] font-bold text-[var(--mp-muted)]";

/** The visitor's search box. Without JavaScript it still works as a normal form. */
export default function SearchForm({ base, criteria: c, words: w, labels, typeGroups, towns, areas }: Props) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [purpose, setPurpose] = useState<string>(c.purpose ?? "");
  const [min, setMin] = useState(String(c.min ?? ""));
  const [max, setMax] = useState(String(c.max ?? ""));

  const base_prices = purpose === "For Rent" ? RENT_PRICES : SALE_PRICES;
  const prices = [...new Set([...base_prices, Number(min), Number(max)])].filter((n) => n > 0).sort((a, b) => a - b);

  // Sale and rent prices are far apart, so changing one clears the price.
  const changePurpose = (next: string) => {
    if ((next === "For Rent") !== (purpose === "For Rent")) { setMin(""); setMax(""); }
    setPurpose(next);
  };
  const changePrice = (set: (v: string) => void, value: string) => {
    set(value);
    if (value && !purpose) setPurpose("For Sale");
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const entries = Object.fromEntries([...new FormData(event.currentTarget)].map(([k, v]) => [k, String(v)]));
    const href = searchHref(base, parseCriteria(entries));
    start(() => router.push(`${href}#results`));
  };

  const priceOptions = prices.map((n) => <option key={n} value={n}>RM {n.toLocaleString("en-MY")}</option>);
  const moreOpen = Boolean(c.beds || c.size || c.tenure || c.sort);

  return (
    <form action={base || "/"} method="get" onSubmit={submit} role="search"
      className="flex max-w-[960px] flex-col gap-3 rounded-2xl border border-[var(--mp-line)] bg-[var(--mp-card)] p-4 text-[var(--mp-ink)]">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <label className={`${labelBox} col-span-2 lg:col-span-6`}>
          {w.keyword}
          <input name="q" type="search" enterKeyHint="search" maxLength={80} defaultValue={c.q ?? ""} placeholder={w.keywordHint}
            className={`${field} placeholder:text-[var(--mp-muted)]`} />
        </label>
        <label className={`${labelBox} lg:col-span-2`}>
          {labels.looking}
          <select name="purpose" value={purpose} onChange={(e) => changePurpose(e.target.value)} className={field}>
            <option value="">{labels.any}</option>
            <option value="For Sale">{labels.buy}</option>
            <option value="For Rent">{labels.rent}</option>
          </select>
        </label>
        <label className={`${labelBox} lg:col-span-2`}>
          {labels.type}
          <select name="category" defaultValue={c.category ? (c.type ? `${c.category}|${c.type}` : c.category) : ""} className={field}>
            <option value="">{labels.anyType}</option>
            {typeGroups.map((g) => (
              <optgroup key={g.category} label={g.all}>
                <option value={g.category}>{g.all}</option>
                {g.types.map((x) => <option key={x.name} value={`${g.category}|${x.name}`}>{x.label}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        <label className={`${labelBox} col-span-2`}>
          {w.area}
          <select name="area" defaultValue={c.area ?? ""} className={field}>
            <option value="">{w.anyArea}</option>
            <optgroup label={w.towns}>
              {towns.map((p) => <option key={p.key} value={p.key}>{p.name} ({p.count})</option>)}
            </optgroup>
            <optgroup label={w.areas}>
              {areas.map((p) => <option key={p.key} value={p.key}>{p.name} ({p.count})</option>)}
            </optgroup>
          </select>
        </label>
        <label className={`${labelBox} lg:col-span-3`}>
          {w.min}
          <select name="min" value={min} onChange={(e) => changePrice(setMin, e.target.value)} className={field}>
            <option value="">{w.anyPrice}</option>
            {priceOptions}
          </select>
        </label>
        <label className={`${labelBox} lg:col-span-3`}>
          {w.max}
          <select name="max" value={max} onChange={(e) => changePrice(setMax, e.target.value)} className={field}>
            <option value="">{w.anyPrice}</option>
            {priceOptions}
          </select>
        </label>
      </div>

      <details open={moreOpen}>
        <summary className="flex min-h-11 cursor-pointer items-center font-bold text-[var(--mp-accent)]">+ {w.more}</summary>
        <div className="grid grid-cols-2 gap-3 pt-1 lg:grid-cols-4">
          <label className={labelBox}>
            {w.beds}
            <select name="beds" defaultValue={c.beds ?? ""} className={field}>
              <option value="">{w.anyBeds}</option>
              {BEDS.map((n) => <option key={n} value={n}>{n}+</option>)}
            </select>
          </label>
          <label className={labelBox}>
            {w.size}
            <select name="size" defaultValue={c.size ?? ""} className={field}>
              <option value="">{w.anySize}</option>
              {SIZES.map((s) => (
                <option key={s.sqft} value={s.sqft}>
                  {s.acres ? `${s.acres} ${s.acres === 1 ? w.acre : w.acres}` : `${s.sqft.toLocaleString("en-MY")} ${w.sqft}`}
                </option>
              ))}
            </select>
          </label>
          <label className={labelBox}>
            {w.tenure}
            <select name="tenure" defaultValue={c.tenure ?? ""} className={field}>
              <option value="">{w.anyTenure}</option>
              <option value="Freehold">{w.freehold}</option>
              <option value="Leasehold">{w.leasehold}</option>
            </select>
          </label>
          <label className={labelBox}>
            {w.sort}
            <select name="sort" defaultValue={c.sort ?? ""} className={field}>
              {SORTS.map((s) => <option key={s} value={s === "new" ? "" : s}>{s === "new" ? w.newest : w[s]}</option>)}
            </select>
          </label>
        </div>
      </details>

      <button type="submit" disabled={busy}
        className="h-12 w-full rounded-[10px] bg-[var(--mp-accent)] px-8 text-base font-extrabold text-[var(--mp-on-accent)] disabled:opacity-60 sm:w-auto sm:self-start">
        {labels.search}
      </button>
    </form>
  );
}
