"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { buildCalendar, notReady, type CalDay, type CalListing, type CalPick } from "@/lib/postCalendar";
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

function SeasonChip({ pick }: { pick: CalPick<CalendarListing> }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold text-[#0a1020]" style={{ background: colorOf(pick.seasonScore) }}>
      {levelOf(pick.seasonScore).label} {pick.seasonScore}
    </span>
  );
}

function PickRow({ pick, lane }: { pick: CalPick<CalendarListing>; lane: "reel" | "groups" }) {
  const l = pick.listing;
  const id = l.id;
  return (
    <div className={`mt-2 flex gap-3 rounded-xl border p-2.5 ${pick.done ? "border-green-300 bg-green-50" : "border-stone-200 bg-stone-50"}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {l.cover ? <img src={l.cover} alt="" className="h-16 w-16 flex-none rounded-lg object-cover" /> : <div className="h-16 w-16 flex-none rounded-lg bg-stone-200" />}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <Link href={`/listings/${id}`} className="truncate text-sm font-bold text-stone-900 underline-offset-2 hover:underline">{l.title || `Listing ${id}`}</Link>
          {pick.done && <span className="rounded-full bg-green-600 px-2 py-0.5 text-[10px] font-bold text-white">✓ DONE</span>}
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
                <Link href={`/listings/${id}?tab=share`} className={btn}>Share</Link>
              </>
            ) : (
              <Link href={`/marketing?listing=${id}`} className={btnPri}>Post to groups</Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function DayCard({ day, big }: { day: CalDay<CalendarListing>; big?: boolean }) {
  const hasWork = day.kind !== "rest";
  return (
    <div className={`${card} ${day.isToday ? "ring-2 ring-[var(--copper)]" : ""}`}>
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className={`${big ? "text-lg" : "text-base"} font-bold text-stone-900`}>
            {day.isToday ? "Today · " : ""}{DAY_NAMES[day.index]} {dateText(day.start)}
          </p>
          <p className="text-[11px] text-stone-500">{MONTHS_FULL[day.month]} heat {day.heat}</p>
        </div>
        <span className="rounded-full px-2.5 py-0.5 text-[10px] font-extrabold text-[#0a1020]" style={{ background: colorOf(day.heat) }}>{levelOf(day.heat).label}</span>
      </div>

      {!hasWork && <p className="mt-3 rounded-xl bg-stone-100 p-3 text-sm text-stone-700">Rest day. Catch up on anything you missed, or switch off.</p>}

      {day.kind === "listing" && (
        <div className="mt-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500">🎬 Reel</p>
          {day.reel ? <PickRow pick={day.reel} lane="reel" /> : <p className="mt-2 text-sm text-stone-600">No listing is ready for a reel. Check the list below.</p>}
        </div>
      )}

      {day.kind === "idea" && day.idea && (
        <div className="mt-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500">💡 Tip or idea</p>
          <div className={`mt-2 rounded-xl border p-3 ${day.idea.done ? "border-green-300 bg-green-50" : "border-stone-200 bg-stone-50"}`}>
            <p className="text-sm font-bold text-stone-900">{day.idea.idea.title} {day.idea.done && <span className="rounded-full bg-green-600 px-2 py-0.5 text-[10px] font-bold text-white">✓ DONE</span>}</p>
            <p className="mt-0.5 text-xs text-stone-600">{day.idea.idea.how}</p>
            {day.isToday && !day.idea.done && <Link href="/marketing/today" className={`${btnPri} mt-2`}>Open today&apos;s idea</Link>}
          </div>
        </div>
      )}

      {hasWork && (
        <div className="mt-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500">👥 Facebook groups · {day.groups.length}</p>
          {day.groups.length === 0 && <p className="mt-2 text-sm text-stone-600">No listing is ready for groups.</p>}
          {day.groups.map((g) => <PickRow key={g.listing.id} pick={g} lane="groups" />)}
        </div>
      )}
    </div>
  );
}

export default function PostCalendar({ listings, shareHistory, fbHistory, serverNow }: { listings: CalendarListing[]; shareHistory: ShareEntry[]; fbHistory: FbEntry[]; serverNow: number }) {
  const [perDay, setPerDay] = useState(3);
  const days = useMemo(() => buildCalendar({ listings, shareHistory, fbHistory, now: serverNow, days: 28, groupsPerDay: perDay }), [listings, shareHistory, fbHistory, serverNow, perDay]);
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

      <DayCard day={today} big />

      {weeks.map((w, i) => (
        <section key={i}>
          <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-stone-600">
            {i === 0 ? "Next 6 days" : `Week of ${dateText(w[0].start)}`}
          </h2>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {w.map((d) => <DayCard key={d.start} day={d} />)}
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
