"use client";

import { useMemo, useRef, useState } from "react";
import { needsTranslation, translationState, type Row, type TranslationState } from "@/lib/listingTranslate";

/*
| Lists every listing with its translation state and translates them one at a time (one request per
| listing, so each stays short). "Translate all that need it" runs through the list and can be stopped.
| Nothing is deleted; translating a listing again replaces only its BM and Chinese text.
*/

export type TranslationRow = Row & {
  id: number;
  status: string | null;
  is_public: boolean | null;
  purpose: string | null;
  category: string | null;
  translated_at: string | null;
};

type Piece = { title: string; description: string; highlights: string[] };
type Result = { ms: Piece; zh: Piece };

const BADGE: Record<TranslationState, { text: string; cls: string }> = {
  empty: { text: "Nothing to translate", cls: "bg-slate-100 text-slate-600" },
  none: { text: "Not translated", cls: "bg-amber-100 text-amber-900" },
  partial: { text: "Partly translated", cls: "bg-amber-100 text-amber-900" },
  stale: { text: "English changed", cls: "bg-orange-100 text-orange-900" },
  done: { text: "Translated", cls: "bg-emerald-100 text-emerald-900" },
};

export default function TranslationsBoard({ rows: initial, missingColumns, loadError }: { rows: TranslationRow[]; missingColumns: boolean; loadError: boolean }) {
  const [rows, setRows] = useState(initial);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [open, setOpen] = useState<number | null>(null);
  const [fresh, setFresh] = useState<Record<number, Result>>({});
  const stop = useRef(false);

  const states = useMemo(() => new Map(rows.map((r) => [r.id, translationState(r)])), [rows]);
  const counts = useMemo(() => {
    const c: Record<TranslationState, number> = { empty: 0, none: 0, partial: 0, stale: 0, done: 0 };
    states.forEach((s) => c[s]++);
    return c;
  }, [states]);
  const todo = rows.filter((r) => needsTranslation(r));

  async function translate(id: number, force = false): Promise<boolean> {
    setBusyId(id);
    setErrors((e) => {
      const n = { ...e };
      delete n[id];
      return n;
    });
    try {
      const res = await fetch("/api/listings/translate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, force }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        setErrors((e) => ({ ...e, [id]: json.error || "Translation failed." }));
        return false;
      }
      if (json.ms && json.zh) {
        setFresh((f) => ({ ...f, [id]: { ms: json.ms, zh: json.zh } }));
        // Mirror what the server saved, so the row shows as translated without a reload.
        setRows((list) =>
          list.map((r) =>
            r.id === id
              ? {
                  ...r,
                  title_ms: json.ms.title || null,
                  title_zh: json.zh.title || null,
                  description_ms: json.ms.description || null,
                  description_zh: json.zh.description || null,
                  highlights_ms: json.ms.highlights.length ? json.ms.highlights : null,
                  highlights_zh: json.zh.highlights.length ? json.zh.highlights : null,
                  translated_at: new Date().toISOString(),
                  translated_hash: json.hash ?? r.translated_hash,
                }
              : r
          )
        );
      }
      return true;
    } catch {
      setErrors((e) => ({ ...e, [id]: "Network problem. Nothing was saved." }));
      return false;
    } finally {
      setBusyId(null);
    }
  }

  async function runAll() {
    const queue = todo.map((r) => r.id);
    if (queue.length === 0 || running) return;
    if (!window.confirm(`Translate ${queue.length} listing${queue.length === 1 ? "" : "s"} into BM and Chinese? It takes a few seconds each and uses a small amount of OpenAI credit. You can stop at any time.`)) return;
    stop.current = false;
    setRunning(true);
    setProgress({ done: 0, total: queue.length });
    let done = 0;
    let failedInARow = 0;
    for (const id of queue) {
      if (stop.current) break;
      const ok = await translate(id);
      done++;
      setProgress({ done, total: queue.length });
      failedInARow = ok ? 0 : failedInARow + 1;
      if (failedInARow >= 3) break; // something is wrong (setup, credit): stop instead of failing 100 times
    }
    setRunning(false);
  }

  if (missingColumns) {
    return (
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900">
        One-time setup needed: run <code>supabase/audit/15_listing_translations.sql</code> in the Supabase SQL editor, then refresh this page.
      </div>
    );
  }

  return (
    <div>
      {loadError && <div className="mb-4 rounded-xl border border-red-300 bg-red-50 p-3 text-red-900">Could not load the listings. Refresh to try again.</div>}

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="rounded-full bg-emerald-100 px-3 py-1 text-emerald-900">{counts.done} translated</span>
        <span className="rounded-full bg-amber-100 px-3 py-1 text-amber-900">{counts.none + counts.partial} not yet</span>
        <span className="rounded-full bg-orange-100 px-3 py-1 text-orange-900">{counts.stale} English changed</span>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-600">{counts.empty} nothing to translate</span>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" onClick={runAll} disabled={running || todo.length === 0 || busyId !== null} className="btn-primary disabled:opacity-40">
          {running ? "Translating..." : `Translate all that need it (${todo.length})`}
        </button>
        {running && (
          <button type="button" onClick={() => (stop.current = true)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">
            Stop after this one
          </button>
        )}
        {progress && (
          <span className="text-sm text-slate-600">
            {progress.done} of {progress.total} done
          </span>
        )}
      </div>

      <ul className="mt-5 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
        {rows.map((r) => {
          const state = states.get(r.id) ?? "none";
          const badge = BADGE[state];
          const result: Result | undefined = fresh[r.id];
          const ms = result?.ms ?? { title: r.title_ms ?? "", description: r.description_ms ?? "", highlights: r.highlights_ms ?? [] };
          const zh = result?.zh ?? { title: r.title_zh ?? "", description: r.description_zh ?? "", highlights: r.highlights_zh ?? [] };
          const isOpen = open === r.id;
          return (
            <li key={r.id} className="p-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{r.title || `Listing #${r.id}`}</div>
                  <div className="text-xs text-slate-500">
                    #{r.id} · {r.purpose ?? ""} {r.category ?? ""} · {r.is_public ? "On the website" : "Not public"}
                  </div>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${badge.cls}`}>{badge.text}</span>
                {state !== "empty" && (
                  <button
                    type="button"
                    onClick={() => translate(r.id, state === "done")}
                    disabled={running || busyId !== null}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-40"
                  >
                    {busyId === r.id ? "Translating..." : state === "done" ? "Redo" : "Translate"}
                  </button>
                )}
                {(ms.title || zh.title || ms.description || zh.description) && (
                  <button type="button" onClick={() => setOpen(isOpen ? null : r.id)} className="text-sm underline">
                    {isOpen ? "Hide" : "View"}
                  </button>
                )}
              </div>
              {errors[r.id] && <div className="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-800">{errors[r.id]}</div>}
              {isOpen && (
                <div className="mt-3 grid gap-4 text-sm sm:grid-cols-2">
                  {([["Bahasa Malaysia", ms], ["中文", zh]] as [string, Piece][]).map(([label, p]) => (
                    <div key={label} className="rounded-lg bg-slate-50 p-3">
                      <div className="text-xs font-bold uppercase tracking-wide text-slate-500">{label}</div>
                      <div className="mt-1 font-semibold">{p.title}</div>
                      {p.description && <p className="mt-2 whitespace-pre-line">{p.description}</p>}
                      {p.highlights.length > 0 && (
                        <ul className="mt-2 list-disc pl-5">
                          {p.highlights.map((h, i) => (
                            <li key={i}>{h}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {rows.length === 0 && <p className="mt-4 text-slate-600">No listings found.</p>}
    </div>
  );
}
