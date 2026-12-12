"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { fmtRM, nearbyAsks, wantSummary, type Evaluated, type Rec } from "@/lib/cobrokeMatch";

/*
| Cobroke Match screen. Paste a WhatsApp requirement, press one button, and see ONLY the listings of
| the same category, each with a photo and a tick or cross for every requirement. The search is kept
| for this browser tab, so coming back from a listing shows the same results.
*/

type Item = {
  listing: { id: number; title: string; area: string | null; city: string | null; price: number | null; category: string | null; purpose: string | null; status: string | null; agent?: string | null; cover: string | null };
  evaluated: Evaluated;
};
type Results = { matches: Item[]; hidden: number; coMatches?: Item[]; coHidden?: number };
type Saved = { inquiry: string; requirements: Rec | null; results: Results | null; near?: Record<number, string> };

const KEY = "mib-cobroke-match";
const EMPTY: Saved = { inquiry: "", requirements: null, results: null };

function subscribe(cb: () => void) {
  window.addEventListener("cobroke-saved", cb);
  return () => window.removeEventListener("cobroke-saved", cb);
}
const snapshot = () => {
  try { return sessionStorage.getItem(KEY) ?? ""; } catch { return ""; }
};
function save(next: Saved) {
  try { sessionStorage.setItem(KEY, JSON.stringify(next)); } catch {}
  window.dispatchEvent(new Event("cobroke-saved"));
}

const ICON = { match: "✓", no: "✗", unknown: "?" } as const;
const ICON_STYLE = { match: "bg-green-100 text-green-700", no: "bg-red-100 text-red-600", unknown: "bg-stone-100 text-stone-500" } as const;

type Filter = "all" | "good" | "full";

export default function AICobrokeMatcher() {
  const raw = useSyncExternalStore(subscribe, snapshot, () => "");
  const saved: Saved = useMemo(() => {
    try { return raw ? { ...EMPTY, ...JSON.parse(raw) } : EMPTY; } catch { return EMPTY; }
  }, [raw]);

  const [busy, setBusy] = useState<"" | "reading" | "matching" | "nearby">("");
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  async function run() {
    if (!saved.inquiry.trim()) {
      setError("Please paste a WhatsApp inquiry first.");
      return;
    }
    setError("");
    setBusy("reading");
    try {
      const read = await fetch("/api/ai/match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inquiry: saved.inquiry.trim() }),
      });
      const readData = await read.json();
      if (!read.ok || !readData.success) throw new Error(readData.error || "Failed to read the inquiry.");
      const requirements = readData.requirements as Rec;
      save({ inquiry: saved.inquiry, requirements, results: null });

      setBusy("matching");
      const res = await fetch("/api/ai/match/listings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requirements }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Failed to find matching listings.");
      const results: Results = { matches: data.matches ?? [], hidden: data.hidden ?? 0, coMatches: data.coMatches ?? [], coHidden: data.coHidden ?? 0 };
      save({ inquiry: saved.inquiry, requirements, results });

      // A hint only: which listings that missed on place are still close by. Never blocks the results.
      const wanted = Array.isArray(requirements.location_keywords) ? (requirements.location_keywords as unknown[]).map(String) : [];
      const asks = nearbyAsks([...results.matches, ...(results.coMatches ?? [])]);
      if (wanted.length && asks.length) {
        setBusy("nearby");
        try {
          const nr = await fetch("/api/ai/match/nearby", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ wanted, places: asks }),
          });
          const nd = await nr.json();
          if (nr.ok && nd.success) save({ inquiry: saved.inquiry, requirements, results, near: nd.nearby ?? {} });
        } catch {
          /* the hint is optional */
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy("");
    }
  }

  function clear() {
    save(EMPTY);
    setError("");
  }

  const req = saved.requirements;
  const results = saved.results;
  const keep = (items: Item[]) => items.filter((m) => (filter === "full" ? m.evaluated.percent === 100 : filter === "good" ? m.evaluated.percent >= 70 : true));
  const mine = keep(results?.matches ?? []);
  const theirs = keep(results?.coMatches ?? []);

  const renderList = (list: Item[], emptyText: string) =>
    list.length === 0 ? (
      <div className="rounded-lg border bg-white p-6 text-center text-sm text-stone-600">{emptyText}</div>
    ) : (
            <div className="space-y-3">
              {list.map(({ listing: l, evaluated: e }) => (
                <article key={l.id} className="flex flex-col gap-4 rounded-lg border bg-white p-4 shadow-sm sm:flex-row">
                  <div className="w-36 sm:w-44 sm:flex-none">
                    {l.cover ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={l.cover} alt="" className="aspect-[4/3] w-full rounded-lg bg-stone-200 object-cover" />
                    ) : (
                      <div className="grid aspect-[4/3] w-full place-items-center rounded-lg bg-stone-100 text-xs text-stone-400">No photo</div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-base font-bold leading-snug text-black">{l.title}</h3>
                        <p className="text-sm text-stone-600">{[l.area, l.city].filter(Boolean).join(", ") || "No area"} · {l.status}{l.agent ? ` · Co-broke: ${l.agent}` : ""}</p>
                      </div>
                      <p className="text-lg font-bold text-green-700">{l.price ? fmtRM(Number(l.price)) : "-"}</p>
                    </div>

                    <div className="mt-2 flex items-center gap-2">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-stone-200">
                        <div className={`h-full rounded-full ${e.percent >= 70 ? "bg-green-600" : e.percent >= 40 ? "bg-amber-500" : "bg-red-500"}`} style={{ width: `${e.percent}%` }} />
                      </div>
                      <span className="text-xs font-semibold text-stone-700">{e.matched} of {e.total}</span>
                    </div>

                    {saved.near?.[l.id] && (
                      <p className="mt-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-900">
                        ≈ Nearby (AI hint, not counted): {saved.near[l.id]}
                      </p>
                    )}

                    <ul className="mt-2 divide-y divide-stone-100 text-sm">
                      {e.rows.map((r) => (
                        <li key={r.key} className="flex items-start gap-2 py-1.5">
                          <span className={`grid h-5 w-5 flex-none place-items-center rounded-full text-xs font-bold ${ICON_STYLE[r.status]}`} aria-label={r.status}>{ICON[r.status]}</span>
                          <span className="w-24 flex-none font-semibold text-stone-800 sm:w-28">{r.label}</span>
                          <span className="min-w-0 flex-1 text-stone-600">
                            <span className="block"><span className="text-stone-400">wants</span> {r.wanted}</span>
                            <span className="block"><span className="text-stone-400">has</span>{" "}
                            <span className={r.status === "no" ? "font-semibold text-red-600" : r.status === "match" ? "font-semibold text-green-700" : ""}>{r.have}</span></span>
                            {r.note && <span className="block text-xs font-semibold text-red-600">{r.note}</span>}
                          </span>
                        </li>
                      ))}
                    </ul>

                    <div className="mt-3 flex justify-end">
                      <a href={`/listings/${l.id}`} target="_blank" rel="noopener noreferrer" className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
                        Open listing ↗
                      </a>
                    </div>
                  </div>
                </article>
              ))}
            </div>
    );

  const category = req && typeof req.category === "string" ? req.category.toLowerCase() : "";
  const purpose = req && req.purpose === "buy" ? "for sale" : req && req.purpose === "rent" ? "for rent" : "";

  return (
    <div className="space-y-5">
      <div className="rounded-lg border bg-white p-4 shadow-sm sm:p-6">
        <textarea
          rows={7}
          value={saved.inquiry}
          onChange={(e) => save({ ...saved, inquiry: e.target.value })}
          placeholder={`Paste WhatsApp inquiry here...\n\nExample:\nWTB factory with land, max 2 acres.\nLocation Ipoh, Batu Gajah, Kanthan.\nBudget RM4.5mill.`}
          className="w-full resize-y rounded-lg border bg-white px-4 py-3 leading-7 text-black"
          disabled={busy !== ""}
        />
        <div className="mt-3 flex flex-wrap gap-3">
          <button type="button" onClick={run} disabled={busy !== ""} className="min-h-11 rounded bg-blue-600 px-5 py-2 font-medium text-white hover:bg-blue-700 disabled:bg-gray-400">
            {busy === "reading" ? "Reading the message…" : busy === "matching" ? "Matching listings…" : busy === "nearby" ? "Checking nearby areas…" : "Find matches"}
          </button>
          <button type="button" onClick={clear} disabled={busy !== ""} className="min-h-11 rounded bg-gray-600 px-5 py-2 font-medium text-white hover:bg-gray-700 disabled:bg-gray-400">
            Clear
          </button>
        </div>
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      </div>

      {req && (
        <div className="rounded-lg border bg-white p-4 shadow-sm sm:p-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">What they want</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {wantSummary(req).map((t, i) => (
              <span key={i} className="rounded-full bg-stone-100 px-3 py-1 text-sm text-stone-900">{t}</span>
            ))}
          </div>
          <details className="mt-3">
            <summary className="cursor-pointer text-xs text-stone-500">Check what the AI read</summary>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {Object.entries(req).map(([k, v]) =>
                v === null || v === "" || (Array.isArray(v) && v.length === 0) || v === false ? null : (
                  <div key={k} className="rounded border bg-stone-50 p-2">
                    <p className="text-[10px] uppercase text-stone-500">{k.replace(/_/g, " ")}</p>
                    <p className="text-sm font-semibold text-black">{Array.isArray(v) ? v.join(", ") : String(v)}</p>
                  </div>
                )
              )}
            </div>
          </details>
        </div>
      )}

      {results && (
        <div>
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-black">
                {results.matches.length + (results.coMatches?.length ?? 0)} {category || "matching"} listing{(results.matches.length + (results.coMatches?.length ?? 0)) === 1 ? "" : "s"} {purpose}
              </h2>
              {results.hidden + (results.coHidden ?? 0) > 0 && <p className="text-xs text-stone-500">{results.hidden + (results.coHidden ?? 0)} other listing{(results.hidden + (results.coHidden ?? 0)) === 1 ? "" : "s"} hidden (different category{purpose ? " or purpose" : ""}).</p>}
            </div>
            <div className="flex gap-1.5">
              {([["all", "All"], ["good", "70%+"], ["full", "Full match"]] as [Filter, string][]).map(([k, label]) => (
                <button key={k} type="button" onClick={() => setFilter(k)} className={`min-h-9 rounded-full border px-3 text-xs font-semibold ${filter === k ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 bg-white text-stone-700"}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          <h3 className="mb-2 text-sm font-bold uppercase tracking-wider text-stone-700">Max&apos;s listings · {mine.length}</h3>
          {renderList(mine, results.matches.length === 0 ? "None of Max's listings match this inquiry." : "Nothing at this level. Try “All”.")}

          <h3 className="mb-2 mt-8 text-sm font-bold uppercase tracking-wider text-stone-700">Co-agents&apos; listings · {theirs.length}</h3>
          {renderList(theirs, (results.coMatches ?? []).length === 0 ? "No co-agent listing matches this inquiry." : "Nothing at this level. Try “All”.")}
        </div>
      )}
    </div>
  );
}
