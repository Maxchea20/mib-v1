"use client";

import { useMemo, useState } from "react";
import { assess, ownerNote, type GroupEntry, type Recent, type SchemeEntry, type SchemeHit, type Stats } from "@/lib/kintaPrices";
import type { Group } from "@/lib/kintaMatch";

/*
| PRICE CHECK. Compares the asking price with registered sales in the same taman (Daerah Kinta).
| What the deals show, not a valuation. Read only: nothing is saved.
*/

export type PriceCheckProps = {
  applies: boolean;
  why: string;
  asking: number | null;
  group: Group | null;
  storey: string | null;
  builtUpSqft: number | null;
  landSqft: number | null;
  place: string;
  hits: SchemeHit[];
  selectedKey: string | null;
  entry: SchemeEntry | null;
  meta: { from: string; to: string; built: string; schemes: number };
};

const LEVEL_STYLE: Record<string, { bg: string; border: string; text: string }> = {
  below: { bg: "#ecfdf5", border: "#34d399", text: "#065f46" },
  typical: { bg: "#f0fdf4", border: "#86efac", text: "#166534" },
  above: { bg: "#fffbeb", border: "#fbbf24", text: "#92400e" },
  "well-above": { bg: "#fef2f2", border: "#f87171", text: "#991b1b" },
  few: { bg: "#f5f5f4", border: "#d6d3d1", text: "#44403c" },
};

const rm = (n: number | null | undefined) => (n === null || n === undefined ? "-" : `RM ${Math.round(n).toLocaleString("en-MY")}`);
const rmK = (n: number | null | undefined) => (n === null || n === undefined ? "-" : n >= 1_000_000 ? `RM ${(n / 1_000_000).toFixed(2)}M` : `RM ${Math.round(n / 1000)}k`);
const monthYear = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
const chip = (on: boolean) => `min-h-9 rounded-full border px-3 text-xs font-semibold ${on ? "border-transparent bg-[var(--copper)] text-white" : "border-stone-300 bg-white text-stone-800"}`;

function groupStats(g: GroupEntry, storey: string): Stats {
  const s = storey !== "all" ? (g[storey] as Stats | undefined) : undefined;
  return s ?? g.all;
}

export default function PriceCheck(p: PriceCheckProps) {
  const [key, setKey] = useState<string | null>(p.selectedKey);
  const [entry, setEntry] = useState<SchemeEntry | null>(p.entry);
  const [group, setGroup] = useState<string | null>(p.group && p.entry?.groups[p.group] ? p.group : null);
  const [storey, setStorey] = useState<string>(p.storey ?? "all");
  const [searching, setSearching] = useState(!p.entry);
  const [text, setText] = useState("");
  const [results, setResults] = useState<SchemeHit[]>(p.hits);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState(false);

  const groups = useMemo(() => (entry ? Object.entries(entry.groups).sort((a, b) => b[1].all.n - a[1].all.n) : []), [entry]);
  const activeGroup = group && entry?.groups[group] ? group : groups[0]?.[0] ?? null;
  const ge = activeGroup && entry ? entry.groups[activeGroup] : null;
  const storeys = ge ? Object.keys(ge).filter((k) => k !== "all" && k !== "recent").sort((a, b) => parseFloat(a) - parseFloat(b)) : [];
  const activeStorey = storeys.includes(storey) ? storey : "all";
  const stats = ge ? groupStats(ge, activeStorey) : null;

  const sizeSqft = activeGroup && ["Condo / flat", "Low-cost flat", "Shop / office", "Unit in complex"].includes(activeGroup) ? p.builtUpSqft : p.landSqft;
  const result = stats && p.asking && activeGroup ? assess(stats, activeGroup as Group, p.asking, sizeSqft) : null;
  const sameGroup = !!p.group && activeGroup === p.group;

  async function pick(k: string) {
    setBusy(true);
    setNote("");
    try {
      const res = await fetch(`/api/price-check?scheme=${encodeURIComponent(k)}`);
      const json = await res.json();
      if (!res.ok || !json.entry) throw new Error("not found");
      setKey(k);
      setEntry(json.entry as SchemeEntry);
      setGroup(p.group && json.entry.groups[p.group] ? p.group : null);
      setStorey(p.storey ?? "all");
      setSearching(false);
    } catch {
      setNote("Could not load that taman. Try again.");
    }
    setBusy(false);
  }

  async function search(t: string) {
    setText(t);
    if (t.trim().length < 2) { setResults(p.hits); return; }
    try {
      const res = await fetch(`/api/price-check?q=${encodeURIComponent(t.trim())}`);
      const json = await res.json();
      setResults((json.hits ?? []) as SchemeHit[]);
    } catch {
      setNote("Search failed. Try again.");
    }
  }

  async function copyNote() {
    if (!stats || !result || !entry || !activeGroup || !p.asking) return;
    const textOut = ownerNote({ place: entry.name, group: activeGroup, stats, a: result, asking: p.asking, from: p.meta.from, to: p.meta.to });
    try { await navigator.clipboard.writeText(textOut); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { setNote("Could not copy. Select the text and copy it yourself."); }
  }

  if (!p.applies) {
    return <div className="rounded-xl border bg-white p-5 text-sm text-stone-700 shadow-sm">{p.why}</div>;
  }

  const style = result ? LEVEL_STYLE[result.level] : LEVEL_STYLE.few;
  const years = stats ? Object.entries(stats.years).filter(([y, v]) => v[1] !== null && v[0] >= 3 && Number(y) >= 2017).sort((a, b) => a[0].localeCompare(b[0])) : [];
  const maxMed = Math.max(1, ...years.map(([, v]) => v[1] ?? 0));
  const recent: Recent[] = ge ? (ge.recent as Recent[]).filter((r) => activeStorey === "all" || r[4] === activeStorey).slice(0, 8) : [];

  return (
    <div className="space-y-4">
      <div className="rounded-xl border bg-white p-4 shadow-sm sm:p-6">
        <p className="text-xs font-bold uppercase tracking-wider text-stone-500">Price check · registered sales in Daerah Kinta</p>

        {/* taman */}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {entry && !searching ? (
            <>
              <p className="text-lg font-bold text-stone-900">{entry.name}</p>
              <span className="text-xs text-stone-500">{entry.area} · {entry.n} deals in the file</span>
              <button type="button" className="text-xs font-semibold text-[var(--copper)] underline" onClick={() => setSearching(true)}>Change taman</button>
            </>
          ) : (
            <p className="text-sm text-stone-700">{p.hits.length > 0 ? "Pick the taman this listing is in:" : `No taman matched “${p.place || "this listing"}”. Search for it:`}</p>
          )}
        </div>

        {searching && (
          <div className="mt-3">
            <input
              value={text}
              onChange={(e) => void search(e.target.value)}
              placeholder="Type the taman name, for example cempaka"
              className="min-h-11 w-full rounded-lg border border-stone-300 px-3 text-sm"
            />
            <div className="mt-2 flex flex-col gap-1.5">
              {results.map((h) => (
                <button key={h.key} type="button" disabled={busy} onClick={() => void pick(h.key)} className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-sm ${h.key === key ? "border-[var(--copper)] bg-[#fffaf3]" : "border-stone-200 bg-stone-50"}`}>
                  <span className="min-w-0 truncate font-semibold">{h.name}</span>
                  <span className="flex-none text-xs text-stone-500">{h.area} · {h.n} deals</span>
                </button>
              ))}
              {results.length === 0 && text.trim().length >= 2 && <p className="text-sm text-stone-600">Nothing found. Only Daerah Kinta is covered (Ipoh, Batu Gajah, Tronoh, Tambun and nearby).</p>}
            </div>
            {entry && <button type="button" className="mt-2 text-xs font-semibold text-stone-600 underline" onClick={() => setSearching(false)}>Cancel</button>}
          </div>
        )}
        {note && <p className="mt-2 text-sm text-red-700">{note}</p>}

        {entry && !searching && (
          <>
            {/* kind of property */}
            <p className="mt-4 text-[11px] font-bold uppercase tracking-wider text-stone-500">Kind of property</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {groups.map(([g, v]) => (
                <button key={g} type="button" className={chip(g === activeGroup)} onClick={() => { setGroup(g); setStorey(p.storey ?? "all"); }}>{g} · {v.all.n}</button>
              ))}
            </div>
            {!sameGroup && p.group && <p className="mt-1.5 text-xs text-amber-800">This listing is a {p.group.toLowerCase()}, but the deals shown are for {activeGroup?.toLowerCase()}.</p>}
            {storeys.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-stone-500">Storeys</span>
                <button type="button" className={chip(activeStorey === "all")} onClick={() => setStorey("all")}>All</button>
                {storeys.map((s) => <button key={s} type="button" className={chip(activeStorey === s)} onClick={() => setStorey(s)}>{s}</button>)}
              </div>
            )}
          </>
        )}
      </div>

      {entry && !searching && stats && result && p.asking && (
        <>
          <div className="rounded-xl border-2 p-4 sm:p-6" style={{ background: style.bg, borderColor: style.border, color: style.text }}>
            <p className="text-xs font-bold uppercase tracking-wider">What the deals show</p>
            <p className="mt-1 text-2xl font-extrabold leading-tight">{result.label}</p>
            <p className="mt-1 text-sm">
              Asking {rm(p.asking)}
              {result.vsMedianPct !== null && <> is <b>{Math.abs(result.vsMedianPct)}% {result.vsMedianPct >= 0 ? "above" : "below"}</b> the middle price of {rm(stats.p[2])}.</>}
              {result.soldBelowPct !== null && !result.weak && <> About <b>{result.soldBelowPct}%</b> of similar deals sold for less.</>}
            </p>
            {result.weak && <p className="mt-1 text-sm">Only {stats.n} deals, so treat this as a rough guide.</p>}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Typical range", `${rmK(stats.p[1])} to ${rmK(stats.p[3])}`],
              ["Middle price", rm(stats.p[2])],
              ["Deals", `${stats.n}`],
              ["Window", `${monthYear(p.meta.from)} to ${monthYear(stats.last)}`],
            ].map(([l, v]) => (
              <div key={l} className="rounded-xl border bg-white p-3 shadow-sm">
                <p className="text-[11px] text-stone-500">{l}</p>
                <p className="text-base font-bold text-stone-900">{v}</p>
              </div>
            ))}
          </div>

          {result.askingPsf !== null && stats.psf && (
            <div className="rounded-xl border bg-white p-4 shadow-sm">
              <p className="text-sm text-stone-800">
                Asking works out to <b>RM {result.askingPsf.toLocaleString("en-MY")}</b> {result.psfLabel}. Similar deals: middle <b>RM {Math.round(stats.psf.med ?? 0).toLocaleString("en-MY")}</b>
                {stats.psf.p25 && stats.psf.p75 ? ` (typical RM ${Math.round(stats.psf.p25)} to RM ${Math.round(stats.psf.p75)})` : ""}
                {result.vsPsfPct !== null && <>, so asking is <b>{Math.abs(result.vsPsfPct)}% {result.vsPsfPct >= 0 ? "above" : "below"}</b>.</>}
              </p>
              {stats.size && <p className="mt-1 text-xs text-stone-500">Typical size of the deals: {Math.round(stats.size).toLocaleString("en-MY")} sq ft.</p>}
            </div>
          )}

          {years.length >= 2 && (
            <div className="rounded-xl border bg-white p-4 shadow-sm">
              <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">Middle price by year</p>
              <div className="mt-3 flex items-end gap-2">
                {years.map(([y, v]) => (
                  <div key={y} className="flex flex-1 flex-col items-center gap-1">
                    <span className="text-[10px] font-semibold text-stone-700">{rmK(v[1])}</span>
                    <div className="w-full rounded-t bg-[var(--copper)]/80" style={{ height: Math.max(6, Math.round(((v[1] ?? 0) / maxMed) * 80)) }} title={`${y}: ${v[0]} deals`} />
                    <span className="text-[10px] text-stone-500">{y}</span>
                    <span className="text-[9px] text-stone-400">{v[0]}</span>
                  </div>
                ))}
              </div>
              <p className="mt-1 text-[10px] text-stone-400">Small number under each year = deals that year.</p>
            </div>
          )}

          {recent.length > 0 && (
            <div className="rounded-xl border bg-white p-4 shadow-sm">
              <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">Latest deals</p>
              <div className="mt-2 divide-y">
                {recent.map((r, i) => (
                  <div key={i} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-stone-900">{rm(r[1])}</p>
                      <p className="truncate text-xs text-stone-500">{r[5] || entry.name}{r[4] ? ` · ${r[4]} storey` : ""}</p>
                    </div>
                    <div className="flex-none text-right text-xs text-stone-600">
                      <p>{monthYear(r[0])}</p>
                      <p>{r[2] ? `${r[2].toLocaleString("en-MY")} sf land` : r[3] ? `${r[3].toLocaleString("en-MY")} sf built-up` : ""}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => void copyNote()} className="min-h-11 rounded-lg bg-[var(--copper)] px-4 text-sm font-semibold text-white">{copied ? "Copied" : "Copy note for the owner"}</button>
            <p className="text-xs text-stone-500">A short message with the numbers above. No names.</p>
          </div>

          <p className="text-xs text-stone-500">
            From Daerah Kinta land registry sales, {monthYear(p.meta.from)} to {monthYear(p.meta.to)}. Sales after that date are not included, and the data does not show condition, renovation, lot position or whether a deal was a launch. Use it to start the price conversation, not as a valuation.
          </p>
        </>
      )}
    </div>
  );
}
