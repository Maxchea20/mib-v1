"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import ThumbImg from "@/components/ThumbImg";
import { supabase } from "@/lib/supabase";
import { jobLabel } from "@/lib/workerQueue";
import {
  addMonths, amountText, buildBatches, byDay, dayKey, groupTotal, isGroupPost, monthCells, monthOf, monthRange, progressText, timeText,
  type Month, type WorkBatch, type WorkJob,
} from "@/lib/workCalendar";
import { MONTHS_FULL } from "@/lib/yearPlan";

/*
| MARKETING > CALENDAR: the whole month of work for Woody, Patty and Becky. Each line is one listing at one time:
| its photo, the time, and how many groups. Press a day to see it in full. It only reads; nothing is changed here.
*/

export type CalendarPhoto = { title: string; photo: string | null };
type Titles = Record<number, CalendarPhoto>;

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const WORKERS = ["Woody", "Patty", "Becky"];
/** Lines shown in a day's box on a computer; the rest are behind "+2 more". */
const LINES = 3;
const PAGE = 1000; // the most rows the database gives at once

const COLORS: Record<string, { bar: string; chip: string }> = {
  Woody: { bar: "border-l-blue-600 bg-blue-50", chip: "bg-blue-600" },
  Patty: { bar: "border-l-pink-600 bg-pink-50", chip: "bg-pink-600" },
  Becky: { bar: "border-l-emerald-600 bg-emerald-50", chip: "bg-emerald-600" },
};
const colorOf = (worker: string) => COLORS[worker] ?? { bar: "border-l-stone-500 bg-stone-100", chip: "bg-stone-500" };

const btn = "min-h-11 inline-flex items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-900 disabled:opacity-50";

function Photo({ src, className }: { src: string | null | undefined; className: string }) {
  return src ? <ThumbImg src={src} alt="" loading="lazy" className={`${className} flex-none object-cover`} /> : <span className={`${className} grid flex-none place-items-center bg-stone-200 text-[10px] text-stone-500`}>🔗</span>;
}

function dayTitle(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
}

/** The month itself, drawn from ready-made batches. */
export function WorkMonth({ month, batches, titles, today }: { month: Month; batches: WorkBatch[]; titles: Titles; today: string }) {
  const [picked, setPicked] = useState<string | null>(null);
  const days = useMemo(() => byDay(batches), [batches]);
  const cells = monthCells(month);
  const open = picked && cells.includes(picked) ? picked : cells.includes(today) ? today : null;
  const openBatches = (open && days.get(open)) || [];

  return (
    <div>
      <div className="overflow-hidden rounded-2xl border border-stone-200 bg-stone-200">
        <div className="grid grid-cols-7 gap-px">
          {WEEKDAYS.map((d) => <div key={d} className="bg-stone-100 py-2 text-center text-xs font-bold text-stone-600">{d}</div>)}
          {cells.map((day, i) => {
            if (!day) return <div key={`blank-${i}`} className="bg-stone-50" />;
            const list = days.get(day) ?? [];
            const groups = groupTotal(list);
            return (
              <button
                key={day}
                type="button"
                onClick={() => setPicked(day)}
                aria-pressed={open === day}
                aria-label={`${dayTitle(day)}: ${list.length === 0 ? "nothing scheduled" : `${list.length} scheduled, ${groups} groups`}`}
                className={`flex min-h-20 min-w-0 flex-col items-stretch gap-1 p-1 text-left align-top sm:min-h-32 sm:p-1.5 ${list.length ? "bg-white" : "bg-stone-50"} ${open === day ? "ring-2 ring-inset ring-stone-900" : "hover:bg-stone-100"}`}
              >
                <span className="flex items-center justify-between gap-1">
                  <span className={`grid h-6 min-w-6 place-items-center rounded-full px-1 text-xs font-bold ${day === today ? "bg-[var(--copper)] text-white" : "text-stone-800"}`}>{Number(day.slice(8))}</span>
                  {groups > 0 && <span className="hidden truncate text-[11px] font-semibold text-stone-600 lg:inline">{groups} groups</span>}
                </span>

                {/* phone and small screens: one small photo per line of work, with its worker's colour */}
                <span className="flex flex-wrap gap-0.5 lg:hidden">
                  {list.slice(0, 4).map((b) => (
                    <span key={b.key} className="relative">
                      <Photo src={b.listingId ? titles[b.listingId]?.photo : null} className="block h-[18px] w-[18px] rounded sm:h-8 sm:w-8" />
                      <span className={`absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-white ${colorOf(b.worker).chip}`} />
                    </span>
                  ))}
                </span>
                {list.length > 0 && <span className="mt-auto text-[11px] font-bold text-stone-700 lg:hidden">{groups > 0 ? groups : `${list.length} job${list.length === 1 ? "" : "s"}`}</span>}

                {/* computer: photo, time, how many groups */}
                <span className="hidden flex-col gap-1 lg:flex">
                  {list.slice(0, LINES).map((b) => (
                    <span key={b.key} className={`flex items-center gap-1.5 rounded border-l-4 p-1 ${colorOf(b.worker).bar}`}>
                      <Photo src={b.listingId ? titles[b.listingId]?.photo : null} className="h-8 w-8 rounded" />
                      <span className="min-w-0 leading-tight">
                        <span className="block truncate text-[11px] font-bold text-stone-900">{timeText(b.at)}</span>
                        <span className="block truncate text-[11px] text-stone-700">{amountText(b)}</span>
                      </span>
                    </span>
                  ))}
                  {list.length > LINES && <span className="text-[11px] font-semibold text-stone-600">+{list.length - LINES} more</span>}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {open && (
        <section className="mt-4 rounded-2xl border border-stone-200 bg-white p-4" aria-live="polite" data-testid="work-day">
          <h3 className="text-base font-bold text-stone-900">{open === today ? "Today · " : ""}{dayTitle(open)}</h3>
          {openBatches.length === 0 ? (
            <p className="mt-2 text-sm text-stone-600">Nothing scheduled on this day.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {openBatches.map((b) => {
                const listing = b.listingId ? titles[b.listingId] : undefined;
                const name = listing?.title || (b.listingId ? `Listing ${b.listingId}` : jobLabel(b.jobType));
                return (
                  <li key={b.key} className={`flex items-center gap-3 rounded-xl border-l-4 p-2.5 ${colorOf(b.worker).bar}`}>
                    <Photo src={listing?.photo} className="h-14 w-14 rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-stone-900">{timeText(b.at)} · {b.worker} · {amountText(b)}</p>
                      {b.listingId ? <Link href={`/listings/${b.listingId}`} className="block truncate text-sm text-stone-800 underline-offset-2 hover:underline">{name}</Link> : <p className="truncate text-sm text-stone-800">{name}</p>}
                      <p className="text-xs text-stone-600">{isGroupPost(b) ? "" : `${jobLabel(b.jobType)} · `}{progressText(b)}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

const COLUMNS = "id, worker_id, job_type, status, scheduled_at, created_at, listing_id:payload->listing_id";

/** One month of jobs. A busy month has over 3,000, so they are read 1,000 at a time. */
async function loadMonth(month: Month): Promise<WorkBatch[]> {
  const { from, to } = monthRange(month);
  const page = (n: number) =>
    supabase
      .from("desktop_jobs")
      .select(COLUMNS, n === 0 ? { count: "exact" } : undefined)
      .or(`and(scheduled_at.gte.${from},scheduled_at.lt.${to}),and(scheduled_at.is.null,created_at.gte.${from},created_at.lt.${to})`)
      .order("id")
      .range(n * PAGE, n * PAGE + PAGE - 1);

  const [workers, first] = await Promise.all([supabase.from("desktop_workers").select("id, worker_name"), page(0)]);
  if (workers.error) throw workers.error;
  if (first.error) throw first.error;
  const more = Math.max(0, Math.ceil((first.count ?? 0) / PAGE) - 1);
  const rest = await Promise.all(Array.from({ length: more }, (_, i) => page(i + 1)));
  for (const r of rest) if (r.error) throw r.error;
  return buildBatches([first, ...rest].flatMap((r) => (r.data ?? []) as unknown as WorkJob[]), workers.data ?? []);
}

export default function WorkCalendar({ titles }: { titles: Titles }) {
  const [month, setMonth] = useState<Month>(() => monthOf(Date.now()));
  const [today, setToday] = useState(() => dayKey(Date.now()));
  const [refresh, setRefresh] = useState(0);
  const [loaded, setLoaded] = useState<{ id: string; batches: WorkBatch[]; error: boolean } | null>(null);

  const monthId = `${month.year}-${month.month}`;
  const wanted = `${monthId}-${refresh}`;
  useEffect(() => {
    let live = true;
    loadMonth(month).then(
      (batches) => live && setLoaded({ id: wanted, batches, error: false }),
      (e) => {
        console.error("Work calendar error:", e);
        if (live) setLoaded({ id: wanted, batches: [], error: true });
      }
    );
    return () => {
      live = false;
    };
  }, [month, wanted]);

  const loading = loaded?.id !== wanted;
  // While refreshing, keep showing the same month; never show another month's work.
  const batches = loaded && loaded.id.startsWith(`${monthId}-`) ? loaded.batches : [];
  const go = (m: Month) => setMonth(m);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button type="button" className={btn} onClick={() => go(addMonths(month, -1))} aria-label="Previous month">←</button>
        <h2 className="min-w-40 text-center text-lg font-bold text-stone-900">{MONTHS_FULL[month.month]} {month.year}</h2>
        <button type="button" className={btn} onClick={() => go(addMonths(month, 1))} aria-label="Next month">→</button>
        <button type="button" className={btn} onClick={() => go(monthOf(Date.now()))}>This month</button>
        <button type="button" className={btn} disabled={loading} onClick={() => { setToday(dayKey(Date.now())); setRefresh((n) => n + 1); }}>{loading ? "Loading..." : "Refresh"}</button>
      </div>

      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-stone-700">
        {WORKERS.map((w) => {
          const mine = batches.filter((b) => b.worker === w);
          const groups = groupTotal(mine);
          return (
            <span key={w} className="inline-flex items-center gap-1.5">
              <span className={`h-3 w-3 rounded-full ${colorOf(w).chip}`} />
              <b>{w}</b> {loading && batches.length === 0 ? "" : groups > 0 ? `${groups.toLocaleString("en-MY")} groups` : `${mine.reduce((n, b) => n + b.total, 0)} jobs`}
            </span>
          );
        })}
      </div>

      {loaded?.error && !loading && <p className="mb-3 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">The calendar could not be loaded. Check your connection and press Refresh.</p>}

      <WorkMonth month={month} batches={batches} titles={titles} today={today} />
    </div>
  );
}
