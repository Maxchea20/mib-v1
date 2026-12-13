"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { HEAT, MONTHS, MONTHS_FULL, colorOf, levelOf, nextHot, pushAndEase } from "@/lib/yearPlan";
import { ALERT_STYLE, MONTH_ALERTS } from "@/lib/dealTiming";
import { readTicks, subscribeTicks, writeTicks } from "@/lib/yearPlanTicks";

/** The Year plan at a glance: this month's heat and the month's to-do list. Same ticks as the Year plan page. */
export default function YearPlanCard({ month, serverNow }: { month: number; serverNow: number }) {
  const alert = MONTH_ALERTS[month];
  const alertStyle = ALERT_STYLE[alert.kind];
  const level = levelOf(HEAT[month]);
  const { push, ease } = pushAndEase(month);
  const missions = alert.actions;
  const hot = nextHot(new Date(serverNow));
  const raw = useSyncExternalStore(subscribeTicks, () => readTicks(month), () => "{}");
  const done: Record<number, boolean> = JSON.parse(raw);
  const doneCount = missions.filter((_, i) => done[i]).length;


  return (
    <section className="overflow-hidden rounded-2xl text-[#f6efe2]" style={{ background: "#0a1020" }}>
      <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-2">
        {/* left: this month */}
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-[0.16em] text-[#9aa6c2]">Year plan · {MONTHS_FULL[month]}</p>
          <div className="mt-1 flex items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold">{level.title}</h2>
              <p className="text-sm text-[#c8c1b3]">{level.blurb}</p>
            </div>
            <div className="text-5xl font-extrabold tabular-nums" style={{ color: colorOf(HEAT[month]) }}>{HEAT[month]}</div>
          </div>

          <div className="mt-4 flex h-[68px] items-end gap-1" aria-label="Heat for each month">
            {HEAT.map((h, i) => (
              <div key={i} className="flex flex-1 flex-col items-center gap-1">
                <div
                  className="w-full rounded-t"
                  title={`${MONTHS[i]} ${h}`}
                  style={{ height: Math.round(8 + ((h - 85) / 30) * 40), background: colorOf(h), opacity: i === month ? 1 : 0.8, outline: i === month ? "2px solid #fff" : "none" }}
                />
                <span className={`text-[9px] ${i === month ? "font-bold text-white" : "text-[#9aa6c2]"}`}>{MONTHS[i][0]}</span>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap gap-1.5">
            {push.map(([n, v]) => <span key={n} className="rounded-full border border-[#16a34a] bg-[#16a34a]/25 px-3 py-1 text-xs font-bold text-[#86efac]">Push {n} {v}</span>)}
            {ease.slice(0, 2).map(([n, v]) => <span key={n} className="rounded-full border border-[#ef4444] bg-[#ef4444]/25 px-3 py-1 text-xs font-bold text-[#fca5a5]">Ease {n} {v}</span>)}
          </div>
          <p className="mt-3 text-sm text-[#c8c1b3]">⏳ <b className="text-white">{MONTHS_FULL[hot.month]}</b> heats up in <b className="text-white">{hot.days}</b> days.</p>
          <Link href={`/year-plan?m=${month}`} className="mt-3 inline-block rounded-full bg-gradient-to-r from-[#ffd27a] to-[#ff7a4d] px-4 py-2 text-xs font-bold text-[#111]">See the full year →</Link>
        </div>

        {/* right: this month's to-do list and the calendar */}
        <div className="min-w-0 space-y-5">
          <div>
            <div className="flex items-center justify-between">
              <p className="text-[10px] uppercase tracking-[0.16em]" style={{ color: alertStyle.color }}>⏰ To do · {alertStyle.label}</p>
              <p className="text-[10px] uppercase tracking-[0.16em] text-[#9aa6c2]">{doneCount} of {missions.length} done</p>
            </div>
            <p className="mt-1 text-sm font-bold leading-snug">{alert.headline}</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#26345a]">
              <div className="h-full rounded-full bg-gradient-to-r from-[#ffd27a] to-[#ff7a4d] transition-[width] duration-500" style={{ width: `${(doneCount / missions.length) * 100}%` }} />
            </div>
            {missions.map((m, i) => (
              <div key={i} className="flex items-center gap-2 border-t border-[#26345a] first:border-t-0 first:mt-1">
                <button
                  role="checkbox"
                  aria-checked={!!done[i]}
                  onClick={() => writeTicks(month, { ...done, [i]: !done[i] })}
                  className="flex min-w-0 flex-1 items-center gap-3 py-2.5 text-left"
                >
                  <span className={`grid h-5 w-5 flex-none place-items-center rounded-md border-2 text-xs font-extrabold ${done[i] ? "border-[#22c55e] bg-[#22c55e] text-white" : "border-[#4b5b82] text-transparent"}`}>✓</span>
                  <b className={`text-sm ${done[i] ? "text-[#9aa6c2] line-through" : ""}`}>{m.text}</b>
                </button>
                <Link href={m.href} className="flex-none rounded-full border border-[#4b5b82] px-3 py-1 text-[11px] font-semibold text-[#ffd27a]">Go →</Link>
              </div>
            ))}
          </div>

          <div className="rounded-xl bg-[#18233f] p-3">
            <p className="text-[10px] uppercase tracking-[0.16em] text-[#86efac]">What to post today</p>
            <p className="mt-1 text-sm text-[#c8c1b3]">The posting calendar picks the reel and the Facebook group listings for today from the Year plan.</p>
            <Link href="/marketing/calendar" className="mt-3 inline-block rounded-full bg-gradient-to-r from-[#ffd27a] to-[#ff7a4d] px-4 py-2 text-xs font-bold text-[#111]">Open the posting calendar →</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
