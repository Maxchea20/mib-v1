"use client";

/* eslint-disable @next/next/no-img-element */
import { useMemo, useState } from "react";
import { agoText, byDay, groupByListing, monthGrid, placesText, summariseListings, type HistoryEntry } from "@/lib/postHistory";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const card = "rounded-xl border border-stone-200 bg-white p-4";
const tabOn = "rounded-lg bg-stone-900 px-4 py-2 text-sm font-semibold text-white";
const tabOff = "rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-800";

function Thumb({ src }: { src?: string }) {
  return src ? (
    <img src={src} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-lg object-cover" />
  ) : (
    <div className="h-14 w-14 shrink-0 rounded-lg bg-stone-200" />
  );
}

export default function PostHistory({ entries, titles, covers, today }: { entries: HistoryEntry[]; titles: Record<number, string>; covers: Record<number, string>; today: string }) {
  const [view, setView] = useState<"recent" | "calendar">("recent");
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [month, setMonth] = useState(Number(today.slice(5, 7)) - 1);
  const [picked, setPicked] = useState<string | null>(today);
  const days = useMemo(() => byDay(entries), [entries]);
  const recent = useMemo(() => summariseListings(entries), [entries]);
  const weeks = monthGrid(year, month);
  const title = (id: number | null, idea: string | null) => (id !== null ? titles[id] ?? `Listing #${id}` : idea ? `Tip idea: ${idea}` : "Post");

  function move(step: number) {
    const d = new Date(Date.UTC(year, month + step, 1));
    setYear(d.getUTCFullYear());
    setMonth(d.getUTCMonth());
  }
  const dayGroups = picked ? groupByListing(days.get(picked) ?? []) : [];

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <button type="button" className={view === "recent" ? tabOn : tabOff} onClick={() => setView("recent")}>Recently posted</button>
        <button type="button" className={view === "calendar" ? tabOn : tabOff} onClick={() => setView("calendar")}>Calendar</button>
      </div>

      {view === "recent" && (
        <div className={card}>
          {recent.length === 0 && <p className="text-sm text-stone-500">No posts recorded yet.</p>}
          <ul className="divide-y divide-stone-100">
            {recent.map((s) => (
              <li key={s.listingId} className="flex items-center gap-3 py-2.5">
                <Thumb src={covers[s.listingId]} />
                <div className="min-w-0">
                  <p className="line-clamp-2 text-sm font-semibold text-stone-900">{titles[s.listingId] ?? `Listing #${s.listingId}`}</p>
                  <p className="text-sm text-stone-700">Last posted <b>{agoText(s.last.day, today)}</b> <span className="text-stone-500">({s.last.day})</span></p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {view === "calendar" && (
        <>
          <div className={card}>
            <div className="mb-3 flex items-center justify-between">
              <button type="button" className={tabOff} onClick={() => move(-1)} aria-label="Previous month">‹</button>
              <p className="text-center font-bold text-stone-900">{MONTHS[month]} {year}</p>
              <button type="button" className={tabOff} onClick={() => move(1)} aria-label="Next month">›</button>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-stone-500">{DOW.map((d) => <div key={d}>{d}</div>)}</div>
            <div className="mt-1 space-y-1">
              {weeks.map((w, i) => (
                <div key={i} className="grid grid-cols-7 gap-1">
                  {w.map((d, j) => {
                    if (!d) return <div key={j} />;
                    const groups = groupByListing(days.get(d) ?? []);
                    return (
                      <button
                        key={j}
                        type="button"
                        onClick={() => setPicked(d)}
                        className={`min-h-14 rounded-lg border p-1 text-left text-xs ${picked === d ? "border-stone-900 bg-stone-100" : "border-stone-200 bg-white"} ${d === today ? "ring-2 ring-amber-400" : ""}`}
                      >
                        <span className="font-semibold text-stone-800">{Number(d.slice(8))}</span>
                        {groups.length > 0 && <span className="mt-0.5 block"><span className="inline-block rounded bg-green-100 px-1.5 font-bold text-green-800">{groups.length}</span></span>}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-stone-500">The number is how many different listings were posted that day.</p>
          </div>

          <div className={card}>
            <p className="mb-2 font-bold text-stone-900">{picked ? `${picked} · ${agoText(picked, today)}` : "Pick a day"}</p>
            {dayGroups.length === 0 && <p className="text-sm text-stone-500">Nothing recorded on this day.</p>}
            <ul className="divide-y divide-stone-100">
              {dayGroups.map((g) => (
                <li key={g.key} className="flex items-center gap-3 py-2.5">
                  <Thumb src={g.listingId !== null ? covers[g.listingId] : undefined} />
                  <div className="min-w-0">
                    <p className="line-clamp-2 text-sm font-semibold text-stone-900">{title(g.listingId, g.ideaKey)}</p>
                    <p className="text-sm text-stone-600">{placesText(g.items)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
