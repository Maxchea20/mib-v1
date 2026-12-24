"use client";

import { useMemo, useState } from "react";
import { agoText, byDay, monthGrid, summariseListings, type HistoryEntry } from "@/lib/postHistory";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const card = "rounded-xl border border-stone-200 bg-white p-4";
const tabOn = "rounded-lg bg-stone-900 px-4 py-2 text-sm font-semibold text-white";
const tabOff = "rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-800";

export default function PostHistory({ entries, titles, today }: { entries: HistoryEntry[]; titles: Record<number, string>; today: string }) {
  const [view, setView] = useState<"calendar" | "listing">("calendar");
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [month, setMonth] = useState(Number(today.slice(5, 7)) - 1);
  const [picked, setPicked] = useState<string | null>(today);
  const days = useMemo(() => byDay(entries), [entries]);
  const summary = useMemo(() => summariseListings(entries), [entries]);
  const weeks = monthGrid(year, month);
  const name = (e: HistoryEntry) => (e.listingId !== null ? titles[e.listingId] ?? `Listing #${e.listingId}` : e.ideaKey ? `Tip idea: ${e.ideaKey}` : "Post");

  function move(step: number) {
    const d = new Date(Date.UTC(year, month + step, 1));
    setYear(d.getUTCFullYear());
    setMonth(d.getUTCMonth());
  }
  const monthTotal = weeks.flat().reduce((n, d) => n + (d ? days.get(d)?.length ?? 0 : 0), 0);
  const dayList = picked ? days.get(picked) ?? [] : [];

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <button type="button" className={view === "calendar" ? tabOn : tabOff} onClick={() => setView("calendar")}>Calendar</button>
        <button type="button" className={view === "listing" ? tabOn : tabOff} onClick={() => setView("listing")}>By listing</button>
      </div>

      {view === "calendar" && (
        <>
          <div className={card}>
            <div className="mb-3 flex items-center justify-between">
              <button type="button" className={tabOff} onClick={() => move(-1)} aria-label="Previous month">‹</button>
              <p className="text-center font-bold text-stone-900">{MONTHS[month]} {year} <span className="block text-xs font-normal text-stone-500">{monthTotal} post{monthTotal === 1 ? "" : "s"} this month</span></p>
              <button type="button" className={tabOff} onClick={() => move(1)} aria-label="Next month">›</button>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-stone-500">{DOW.map((d) => <div key={d}>{d}</div>)}</div>
            <div className="mt-1 space-y-1">
              {weeks.map((w, i) => (
                <div key={i} className="grid grid-cols-7 gap-1">
                  {w.map((d, j) => {
                    if (!d) return <div key={j} />;
                    const list = days.get(d) ?? [];
                    const ids = [...new Set(list.map((e) => e.listingId ?? e.ideaKey))];
                    return (
                      <button
                        key={j}
                        type="button"
                        onClick={() => setPicked(d)}
                        className={`min-h-16 rounded-lg border p-1 text-left text-xs sm:min-h-24 ${picked === d ? "border-stone-900 bg-stone-100" : "border-stone-200 bg-white"} ${d === today ? "ring-2 ring-amber-400" : ""}`}
                      >
                        <span className="font-semibold text-stone-800">{Number(d.slice(8))}</span>
                        {list.length > 0 && (
                          <span className="mt-1 block">
                            <span className="inline-block rounded bg-green-100 px-1.5 font-bold text-green-800">{list.length}</span>
                            <span className="mt-0.5 hidden truncate text-[11px] text-stone-600 sm:block">{ids.length} listing{ids.length === 1 ? "" : "s"}</span>
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          <div className={card}>
            <p className="mb-2 font-bold text-stone-900">{picked ? `${picked} · ${agoText(picked, today)}` : "Pick a day"}</p>
            {dayList.length === 0 && <p className="text-sm text-stone-500">Nothing recorded on this day.</p>}
            <ul className="divide-y divide-stone-100">
              {dayList.map((e, i) => (
                <li key={i} className="py-2 text-sm">
                  <p className="font-medium text-stone-900">{name(e)}</p>
                  <p className="text-stone-600">
                    {e.where}{e.time ? ` · ${e.time}` : ""}
                    {e.status === "removed" && <span className="ml-2 text-red-700">removed</span>}
                    {e.status === "removing" && <span className="ml-2 text-amber-700">being removed</span>}
                    {e.status === "remove_failed" && <span className="ml-2 text-red-700">removal failed</span>}
                    {e.postUrl && <a href={e.postUrl} target="_blank" rel="noreferrer" className="ml-2 text-blue-700 underline">open post</a>}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}

      {view === "listing" && (
        <div className={card}>
          <p className="mb-2 text-sm text-stone-600">Each listing, last post first. Removed Facebook posts are not counted.</p>
          {summary.length === 0 && <p className="text-sm text-stone-500">No posts recorded yet.</p>}
          <ul className="divide-y divide-stone-100">
            {summary.map((s) => (
              <li key={s.listingId} className="py-2 text-sm">
                <p className="font-medium text-stone-900">{titles[s.listingId] ?? `Listing #${s.listingId}`}</p>
                <p className="text-stone-700">Last posted {agoText(s.last.day, today)} ({s.last.day}) · {s.last.where}</p>
                <p className="text-xs text-stone-500">{s.total} post{s.total === 1 ? "" : "s"} in total · {s.places.join(", ")}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
