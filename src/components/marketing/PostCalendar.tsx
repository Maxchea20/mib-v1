"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { buildCalendar, notReady, type CalDay, type CalListing, type CalPick, type CalTick } from "@/lib/postCalendar";
import { ALERT_STYLE, MONTH_ALERTS } from "@/lib/dealTiming";
import { MONTHS_FULL, colorOf, levelOf } from "@/lib/yearPlan";
import { placeOf, priceText } from "@/lib/shareKit";
import type { ShareEntry } from "@/lib/todayPlan";
import type { FbEntry } from "@/lib/postCalendar";

/*
| The calendar: today's list first, then the next weeks. Each day has a reel pick and
| a few Facebook-group picks. Buttons open the existing pages (make a reel, share, post to groups).
*/

export type CalendarListing = CalListing & { cover: string | null };

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const card = "bg-white border border-stone-200 rounded-2xl p-4 sm:p-5";
const btn = "min-h-9 inline-flex items-center rounded-lg border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-900";
const btnPri = "min-h-9 inline-flex items-center rounded-lg bg-[var(--copper)] px-3 text-xs font-semibold text-white";

function dateText(start: number): string {
  // start is Malaysia midnight; show it in Malaysia time
  return new Date(start + 8 * 3_600_000).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

type Toggle = (day: CalDay<CalendarListing>, items: { key: string; on: boolean }[]) => void;

function TickBox({ checked, partial, locked, label, onClick }: { checked: boolean; partial?: boolean; locked?: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={partial ? "mixed" : checked}
      aria-label={label}
      title={locked ? "Already recorded by the system" : label}
      disabled={locked}
      onClick={onClick}
      className={`grid h-8 w-8 flex-none place-items-center rounded-lg border-2 text-base font-extrabold transition ${
        checked ? "border-green-600 bg-green-600 text-white" : partial ? "border-green-600 bg-green-100 text-green-700" : "border-stone-400 bg-white text-transparent hover:border-stone-600"
      } ${locked ? "opacity-70" : ""}`}
    >
      {partial && !checked ? "–" : "✓"}
    </button>
  );
}

function SeasonChip({ pick }: { pick: CalPick<CalendarListing> }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold text-[#0a1020]" style={{ background: colorOf(pick.seasonScore) }}>
      {levelOf(pick.seasonScore).label} {pick.seasonScore}
    </span>
  );
}

function PickRow({ pick, lane, onTick, canTick }: { pick: CalPick<CalendarListing>; lane: "reel" | "groups"; onTick: () => void; canTick: boolean }) {
  const l = pick.listing;
  const id = l.id;
  return (
    <div className={`mt-2 flex gap-3 rounded-xl border p-2.5 ${pick.done ? "border-green-300 bg-green-50" : "border-stone-200 bg-stone-50"}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {l.cover ? <img src={l.cover} alt="" className="h-16 w-16 flex-none rounded-lg object-cover" /> : <div className="h-16 w-16 flex-none rounded-lg bg-stone-200" />}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <Link href={`/listings/${id}`} className="truncate text-sm font-bold text-stone-900 underline-offset-2 hover:underline">{l.title || `Listing ${id}`}</Link>
          {pick.done && <span className="rounded-full bg-green-600 px-2 py-0.5 text-[10px] font-bold text-white">{pick.status === "scheduled" ? "✓ SCHEDULED" : "✓ POSTED"}</span>}
        </div>
        <p className="truncate text-xs text-stone-600">{priceText(l, "en")}{placeOf(l) ? ` · ${placeOf(l)}` : ""}</p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <SeasonChip pick={pick} />
          {pick.reasons.slice(0, 2).map((r, i) => <span key={i} className="text-[11px] text-stone-600">{i === 0 && !pick.done ? "" : "· "}{r}</span>)}
        </div>
        {!pick.done && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {lane === "reel" ? (
              <>
                <Link href={`/listings/${id}?tab=video`} className={btnPri}>Make reel</Link>
                <Link href={`/marketing/today?listing=${id}`} className={btn}>Captions</Link>
              </>
            ) : (
              <Link href={`/marketing?listing=${id}`} className={btnPri}>Post to groups</Link>
            )}
          </div>
        )}
      </div>
      <TickBox
        checked={pick.done}
        locked={pick.source === "history" || !canTick}
        label={pick.done ? "Untick: not posted" : "Tick: I posted or scheduled this"}
        onClick={onTick}
      />
    </div>
  );
}

function DayCard({ day, big, onToggle, canTick }: { day: CalDay<CalendarListing>; big?: boolean; onToggle: Toggle; canTick: boolean }) {
  const hasWork = day.kind !== "rest";
  const items: { key: string; done: boolean; locked: boolean }[] = [
    ...(day.reel ? [{ key: day.reel.key, done: day.reel.done, locked: day.reel.source === "history" }] : []),
    ...(day.idea ? [{ key: day.idea.key, done: day.idea.done, locked: day.idea.source === "history" }] : []),
    ...day.groups.map((g) => ({ key: g.key, done: g.done, locked: g.source === "history" })),
  ];
  const doneCount = items.filter((i) => i.done).length;
  const allDone = items.length > 0 && doneCount === items.length;
  const one = (key: string, done: boolean) => onToggle(day, [{ key, on: !done }]);
  return (
    <div className={`${card} ${day.isToday ? "ring-2 ring-[var(--copper)]" : ""}`}>
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className={`${big ? "text-lg" : "text-base"} font-bold text-stone-900`}>
            {day.isToday ? "Today · " : ""}{DAY_NAMES[day.index]} {dateText(day.start)}
          </p>
          <p className="text-[11px] text-stone-500">{MONTHS_FULL[day.month]} heat {day.heat}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full px-2.5 py-0.5 text-[10px] font-extrabold text-[#0a1020]" style={{ background: colorOf(day.heat) }}>{levelOf(day.heat).label}</span>
        </div>
      </div>

      {items.length > 0 && (
        <div className="mt-3 flex items-center gap-3 rounded-xl bg-stone-100 px-3 py-2">
          <TickBox
            checked={allDone}
            partial={doneCount > 0 && !allDone}
            locked={!canTick || items.every((i) => i.locked)}
            label={allDone ? "Untick all for this day" : "Tick all for this day"}
            onClick={() => onToggle(day, items.filter((i) => !i.locked).map((i) => ({ key: i.key, on: !allDone })))}
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-stone-900">{allDone ? "All done for this day" : "Tick all for this day"}</p>
            <p className="text-[11px] text-stone-600">{doneCount} of {items.length} {day.isToday ? "posted" : "posted or scheduled"}</p>
          </div>
        </div>
      )}

      {!hasWork && <p className="mt-3 rounded-xl bg-stone-100 p-3 text-sm text-stone-700">Rest day. Catch up on anything you missed, or switch off.</p>}

      {day.kind === "listing" && (
        <div className="mt-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500">🎬 Reel</p>
          {day.reel ? <PickRow pick={day.reel} lane="reel" canTick={canTick} onTick={() => one(day.reel!.key, day.reel!.done)} /> : <p className="mt-2 text-sm text-stone-600">No listing is ready for a reel. Check the list below.</p>}
        </div>
      )}

      {day.kind === "idea" && day.idea && (
        <div className="mt-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500">💡 Tip or idea</p>
          <div className={`mt-2 rounded-xl border p-3 ${day.idea.done ? "border-green-300 bg-green-50" : "border-stone-200 bg-stone-50"}`}>
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-stone-900">{day.idea.idea.title} {day.idea.done && <span className="rounded-full bg-green-600 px-2 py-0.5 text-[10px] font-bold text-white">{day.idea.status === "scheduled" ? "✓ SCHEDULED" : "✓ POSTED"}</span>}</p>
                <p className="mt-0.5 text-xs text-stone-600">{day.idea.idea.how}</p>
                {day.isToday && !day.idea.done && <Link href="/marketing/today" className={`${btnPri} mt-2`}>Open today&apos;s idea</Link>}
              </div>
              <TickBox
                checked={day.idea.done}
                locked={day.idea.source === "history" || !canTick}
                label={day.idea.done ? "Untick: not posted" : "Tick: I posted or scheduled this"}
                onClick={() => one(day.idea!.key, day.idea!.done)}
              />
            </div>
          </div>
        </div>
      )}

      {hasWork && (
        <div className="mt-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500">👥 Facebook groups · {day.groups.length}</p>
          {day.groups.length === 0 && <p className="mt-2 text-sm text-stone-600">No listing is ready for groups.</p>}
          {day.groups.map((g) => <PickRow key={g.listing.id} pick={g} lane="groups" canTick={canTick} onTick={() => one(g.key, g.done)} />)}
        </div>
      )}
    </div>
  );
}

export default function PostCalendar({ listings, shareHistory, fbHistory, serverNow, ticks: initialTicks, ticksReady }: { listings: CalendarListing[]; shareHistory: ShareEntry[]; fbHistory: FbEntry[]; serverNow: number; ticks: CalTick[]; ticksReady: boolean }) {
  const [perDay, setPerDay] = useState(3);
  const [ticks, setTicks] = useState<CalTick[]>(initialTicks);
  const [error, setError] = useState("");
  const days = useMemo(() => buildCalendar({ listings, shareHistory, fbHistory, now: serverNow, days: 28, groupsPerDay: perDay, ticks }), [listings, shareHistory, fbHistory, serverNow, perDay, ticks]);

  // Ticking saves right away. A tick on a day after today is "scheduled", today or earlier is "posted".
  const toggle: Toggle = async (day, items) => {
    if (!ticksReady || items.length === 0) return;
    const status: CalTick["status"] = day.isToday ? "posted" : "scheduled";
    const before = ticks;
    const on = items.filter((i) => i.on).map((i) => i.key);
    const off = items.filter((i) => !i.on).map((i) => i.key);
    setTicks((cur) => [
      ...cur.filter((t) => !(t.day === day.date && (on.includes(t.item_key) || off.includes(t.item_key)))),
      ...on.map((item_key) => ({ day: day.date, item_key, status })),
    ]);
    setError("");
    try {
      if (on.length) {
        const { error: e } = await supabase.from("calendar_ticks").upsert(on.map((item_key) => ({ day: day.date, item_key, status })), { onConflict: "day,item_key" });
        if (e) throw e;
      }
      if (off.length) {
        const { error: e } = await supabase.from("calendar_ticks").delete().eq("day", day.date).in("item_key", off);
        if (e) throw e;
      }
    } catch {
      setTicks(before);
      setError("The tick could not be saved. Check your connection and try again.");
    }
  };
  const blocked = useMemo(() => notReady(listings), [listings]);
  const [today, ...rest] = days;
  const weeks: CalDay<CalendarListing>[][] = [];
  rest.forEach((d, i) => { if (i % 7 === 0) weeks.push([]); weeks[weeks.length - 1].push(d); });
  const alert = MONTH_ALERTS[today.month];
  const st = ALERT_STYLE[alert.kind];
  const eligibleCount = listings.length - blocked.length;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border p-4" style={{ borderColor: st.color, background: "#0a1020", color: "#f6efe2" }}>
        <p className="text-[10px] uppercase tracking-[0.16em] text-[#9aa6c2]">⏰ Year plan · {MONTHS_FULL[today.month]}</p>
        <p className="mt-1 text-base font-bold">{alert.headline}</p>
        <p className="mt-1 text-sm text-[#c8c1b3]">{alert.why}</p>
        <Link href={`/year-plan?m=${today.month}`} className="mt-2 inline-block text-xs font-semibold text-[#ffd27a] underline">See the full Year plan →</Link>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-sm text-stone-700">
        <span><b>{eligibleCount}</b> listings ready to post</span>
        <label className="flex items-center gap-2">
          Groups per day
          <span className="flex gap-1" role="group" aria-label="Groups per day">
            {[2, 3, 5].map((n) => (
              <button key={n} onClick={() => setPerDay(n)} className={`min-h-9 min-w-9 rounded-lg border px-2 text-xs font-bold ${perDay === n ? "border-transparent bg-[var(--copper)] text-white" : "border-stone-300 bg-white text-stone-800"}`}>{n}</button>
            ))}
          </span>
        </label>
      </div>

      {eligibleCount === 0 && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">No listing is ready to post yet. A listing needs to be Available, public on the website, and have at least 3 photos.</p>
      )}

      {!ticksReady && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          The tick boxes need one more setup step. Run <b>supabase/audit/17_calendar_ticks.sql</b> in the Supabase SQL Editor, then reload this page.
        </p>
      )}
      {error && <p className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">{error}</p>}

      <DayCard day={today} big onToggle={toggle} canTick={ticksReady} />

      {weeks.map((w, i) => (
        <section key={i}>
          <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-stone-600">
            {i === 0 ? "Next 6 days" : `Week of ${dateText(w[0].start)}`}
          </h2>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {w.map((d) => <DayCard key={d.start} day={d} onToggle={toggle} canTick={ticksReady} />)}
          </div>
        </section>
      ))}

      {blocked.length > 0 && (
        <div className={card}>
          <p className="text-xs font-bold uppercase tracking-wider text-stone-600">Not in the calendar yet · {blocked.length}</p>
          <p className="mt-1 text-sm text-stone-600">These Available listings cannot be posted until the problem is fixed.</p>
          {blocked.slice(0, 15).map((b) => (
            <Link key={b.listing.id} href={`/listings/${b.listing.id}`} className="mt-2 flex items-center justify-between gap-3 rounded-xl bg-stone-50 px-3 py-2 text-sm">
              <span className="min-w-0 truncate font-semibold">{b.listing.title || `Listing ${b.listing.id}`}</span>
              <span className="flex-none text-xs text-red-700">{b.why}</span>
            </Link>
          ))}
          {blocked.length > 15 && <p className="mt-2 text-xs text-stone-500">+ {blocked.length - 15} more</p>}
        </div>
      )}

      <p className="text-center text-xs text-stone-500">
        The plan follows the Year plan (hot types first), then rotates so nothing repeats too soon. Reels rest a listing for 3 days, groups for 7. What you post is recorded, and the calendar adjusts.
      </p>
    </div>
  );
}
