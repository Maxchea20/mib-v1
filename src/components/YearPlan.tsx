"use client";

import Link from "next/link";
import { readTicks, subscribeTicks, writeTicks } from "@/lib/yearPlanTicks";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  CATEGORIES, HEAT, MONTHS, MONTHS_FULL, MONTH_EMOJI,
  colorOf, levelOf, missionsFor, nextHot, pushAndEase, ranked, seasonFit,
} from "@/lib/yearPlan";
import { ALERT_STYLE, DEAL_TIMING, DEAL_TYPES, MONTH_ALERTS, dealTypeFor, nextTwelve } from "@/lib/dealTiming";

export type PlanListingRow = {
  id: number;
  title: string;
  category: string | null;
  purpose: string | null;
  price: number | null;
  isPublic: boolean;
  place: string | null;
  property_type: string | null;
  property_sub_type: string | null;
  land_type: string | null;
};

function dealColor(v: number): string {
  if (v >= 115) return "#22c55e";
  if (v >= 105) return "#a3e635";
  if (v >= 95) return "#facc15";
  if (v >= 88) return "#fb923c";
  return "#ef4444";
}

const HERO_BG: Record<string, string> = {
  hot: "linear-gradient(135deg,#0f3a2a,#1c5a2a)",
  warm: "linear-gradient(135deg,#2e3a14,#4a5a1c)",
  mild: "linear-gradient(135deg,#3a3014,#5a481c)",
  cool: "linear-gradient(135deg,#142a44,#1e3a5a)",
};


function ListingRow({ l, fit }: { l: PlanListingRow; fit: ReturnType<typeof seasonFit> }) {
  return (
    <Link href={`/listings/${l.id}`} className="mt-2 flex items-center gap-3 rounded-xl bg-[#18233f] px-3 py-2.5">
      <span className="grid h-9 w-9 flex-none place-items-center rounded-lg text-xs font-extrabold text-[#0a1020]" style={{ background: colorOf(fit.score) }}>{fit.score}</span>
      <span className="min-w-0 flex-1">
        <b className="block truncate text-sm">{l.title}</b>
        <small className="block truncate text-[11px] text-[#9aa6c2]">
          {fit.category}{l.place ? ` · ${l.place}` : ""}
          {fit.score <= 92 && fit.monthsToBest > 0 ? ` · best in ${MONTHS[fit.bestMonth]} (${fit.bestScore})` : ""}
        </small>
      </span>
      <span className="flex-none text-[#9aa6c2]">›</span>
    </Link>
  );
}

function Wheel({ sel, onPick }: { sel: number; onPick: (i: number) => void }) {
  const L = levelOf(HEAT[sel]);
  const pt = (a: number, r: number) => `${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`;
  return (
    <svg viewBox="-160 -160 320 320" className="mx-auto w-full max-w-[340px] overflow-visible" role="img" aria-label="Twelve months coloured by search heat">
      <circle r="74" fill="#121b31" stroke="#26345a" />
      {HEAT.map((h, i) => {
        const a0 = ((i * 30 - 104) * Math.PI) / 180;
        const a1 = ((i * 30 - 76) * Math.PI) / 180;
        const am = ((i * 30 - 90) * Math.PI) / 180;
        const r1 = 80 + (h - 85) * 2.1;
        const on = i === sel;
        return (
          <g
            key={i}
            onClick={() => onPick(i)}
            className="yp-seg cursor-pointer"
            style={{ animationDelay: `${i * 55}ms`, filter: on ? "drop-shadow(0 0 8px #fff)" : undefined }}
          >
            <path
              d={`M${pt(a0, 80)} L${pt(a0, r1)} A${r1},${r1} 0 0 1 ${pt(a1, r1)} L${pt(a1, 80)} A80,80 0 0 0 ${pt(a0, 80)}Z`}
              fill={colorOf(h)}
              opacity={on ? 1 : 0.88}
              stroke={on ? "#fff" : "none"}
              strokeWidth={3}
            />
            <text
              x={Math.cos(am) * (r1 + 12)} y={Math.sin(am) * (r1 + 12) + 4}
              fontSize="11" fontWeight="700" textAnchor="middle" fill={on ? "#fff" : "#9aa6c2"}
            >
              {MONTHS[i][0]}
            </text>
          </g>
        );
      })}
      <text y="-14" textAnchor="middle" fontSize="12" letterSpacing="3" fill="#9aa6c2">{MONTHS[sel].toUpperCase()}</text>
      <text y="24" textAnchor="middle" fontSize="44" fontWeight="800" fill="#fff">{HEAT[sel]}</text>
      <text y="44" textAnchor="middle" fontSize="11" letterSpacing="2" fill="#ffd27a">{L.label}</text>
    </svg>
  );
}

type Spark = { x: number; y: number; vx: number; vy: number; r: number; c: string; l: number };

// Module level so the random numbers are not drawn during render.
function launchConfetti(c: HTMLCanvasElement, sparks: Spark[], prevRaf: number, x: number, y: number, n: number): number {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return prevRaf;
  c.width = innerWidth; c.height = innerHeight;
  const cols = ["#ffd27a", "#ff7a4d", "#22c55e", "#7dd3fc", "#f9a8d4"];
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = 2 + Math.random() * 5;
    sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 3, r: 2 + Math.random() * 3, c: cols[i % 5], l: 50 + Math.random() * 30 });
  }
  cancelAnimationFrame(prevRaf);
  const ctx = c.getContext("2d")!;
  let id = 0;
  const tick = () => {
    ctx.clearRect(0, 0, c.width, c.height);
    for (let i = sparks.length - 1; i >= 0; i--) if (sparks[i].l <= 0) sparks.splice(i, 1);
    for (const p of sparks) {
      p.x += p.vx; p.y += p.vy; p.vy += 0.16; p.l--;
      ctx.globalAlpha = Math.min(1, p.l / 25); ctx.fillStyle = p.c;
      ctx.fillRect(p.x, p.y, p.r * 1.6, p.r);
    }
    if (sparks.length) id = requestAnimationFrame(tick); else ctx.clearRect(0, 0, c.width, c.height);
  };
  id = requestAnimationFrame(tick);
  return id;
}

export default function YearPlan({ listings, initialMonth }: { listings: PlanListingRow[]; initialMonth: number | null }) {
  const [now] = useState(() => new Date());
  const [sel, setSel] = useState(initialMonth ?? now.getMonth());
  const cv = useRef<HTMLCanvasElement>(null);
  const sparks = useRef<Spark[]>([]);
  const raf = useRef(0);

  // Ticks live in localStorage (this device only); read through a store so there is no hydration mismatch.
  const raw = useSyncExternalStore(subscribeTicks, () => readTicks(sel), () => "{}");
  const done: Record<number, boolean> = JSON.parse(raw);

  const level = levelOf(HEAT[sel]);
  const { push, ease } = pushAndEase(sel);
  const missions = missionsFor(sel);
  const doneCount = missions.filter((_, i) => done[i]).length;
  const fits = listings.map((l) => ({ l, fit: seasonFit(l, sel) }));
  const pushNow = fits.filter((x) => x.fit.score >= 101).sort((a, b) => b.fit.score - a.fit.score);
  const prepare = fits.filter((x) => x.fit.score <= 92).sort((a, b) => a.fit.monthsToBest - b.fit.monthsToBest);
  const hot = nextHot(now);
  const hotTop = ranked(hot.month)[0];
  const alert = MONTH_ALERTS[sel];
  const alertStyle = ALERT_STYLE[alert.kind];
  const nextAlert = MONTH_ALERTS[(sel + 1) % 12];
  const mine: Record<string, number> = {};
  for (const l of listings) { const t = dealTypeFor(l); if (t) mine[t] = (mine[t] ?? 0) + 1; }
  const roadmap = nextTwelve(now.getMonth());
  const facFull = CATEGORIES["Factory sales"];
  const facPeak = facFull.indexOf(Math.max(...facFull));

  function burst(x: number, y: number, n: number) {
    const c = cv.current;
    if (c) raf.current = launchConfetti(c, sparks.current, raf.current, x, y, n);
  }
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  function toggle(i: number, el: HTMLElement) {
    const next = { ...done, [i]: !done[i] };
    writeTicks(sel, next);
    if (next[i]) {
      const r = el.getBoundingClientRect();
      const all = missions.every((_, k) => next[k]);
      burst(r.left + r.width / 2, r.top + r.height / 2, all ? 90 : 22);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-4 rounded-3xl p-4 text-[#f6efe2] sm:p-6 lg:max-w-6xl lg:p-8" style={{ background: "#0a1020" }}>
      <style>{`
        @keyframes yp-pop{from{opacity:0;transform:scale(.35) rotate(-20deg)}to{opacity:1;transform:none}}
        @keyframes yp-grow{from{width:0}}
        .yp-bar{animation:yp-grow .8s cubic-bezier(.2,.9,.3,1) both}
        .yp-seg{transform-box:fill-box;transform-origin:center;animation:yp-pop .7s cubic-bezier(.2,.9,.3,1.2) both}
        @media (prefers-reduced-motion:reduce){.yp-seg,.yp-bar{animation:none}}
      `}</style>
      <canvas ref={cv} className="pointer-events-none fixed inset-0 z-50" />

      {/* Phone: one column. Desktop: the wheel and this month stay on the left, the work sits on the right. */}
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,430px)_minmax(0,1fr)] lg:items-start lg:gap-8">
      <div className="contents lg:flex lg:flex-col lg:gap-4">

      <div className="order-1 lg:order-none">
        <p className="text-[10px] uppercase tracking-[0.16em] text-[#9aa6c2]">MIB / Marketing</p>
        <h1 className="bg-gradient-to-r from-[#ffd27a] to-[#ff7a4d] bg-clip-text text-4xl font-extrabold text-transparent">Year plan</h1>
        <p className="text-[#c8c1b3]">Ride the hot months. Rest in the cold ones. Tap any month.</p>
      </div>

      <div className="order-2 lg:order-none" style={{ background: "radial-gradient(70% 60% at 50% 45%,#2b1f45 0%,rgba(10,16,32,0) 70%)" }}>
        <Wheel sel={sel} onPick={setSel} />
      </div>

      <div className="order-3 lg:order-none flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] lg:flex-wrap lg:overflow-visible">
        {MONTHS.map((m, i) => (
          <button
            key={m}
            onClick={() => setSel(i)}
            className={`min-h-9 flex-none rounded-full border px-3.5 text-xs font-semibold ${
              i === sel ? "border-transparent bg-gradient-to-r from-[#ffd27a] to-[#ff7a4d] text-[#111]" : "border-[#26345a] bg-[#121b31] text-[#9aa6c2]"
            }`}
          >
            {m}
          </button>
        ))}
      </div>

      <div className="order-4 lg:order-none rounded-2xl border border-white/15 p-4" style={{ background: HERO_BG[level.key] }}>
        <p className="text-[10px] uppercase tracking-[0.16em] text-white/70">{sel === now.getMonth() ? "Right now · " : ""}{MONTHS_FULL[sel]}</p>
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">{level.title}</h2>
            <p className="text-sm text-white/80">{level.blurb}</p>
          </div>
          <div className="text-5xl font-extrabold tabular-nums">{HEAT[sel]}</div>
        </div>
        <p className="mt-3 text-[10px] uppercase tracking-widest text-white/70">Push</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {push.map(([n, v]) => (
            <span key={n} className="rounded-full border border-[#16a34a] bg-[#16a34a]/25 px-3 py-1 text-xs font-bold text-[#86efac]">{n} {v}</span>
          ))}
        </div>
        <p className="mt-3 text-[10px] uppercase tracking-widest text-white/70">Ease off</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {ease.length ? ease.map(([n, v]) => (
            <span key={n} className="rounded-full border border-[#ef4444] bg-[#ef4444]/25 px-3 py-1 text-xs font-bold text-[#fca5a5]">{n} {v}</span>
          )) : <span className="text-xs text-white/70">Nothing is cold this month</span>}
        </div>
      </div>

      <div className="rounded-2xl border border-[#26345a] bg-[#121b31] p-4 order-7 lg:order-none">
        <p className="text-[10px] uppercase tracking-[0.16em] text-[#9aa6c2]">⏳ Next hot season</p>
        <div className="mt-2 grid grid-cols-3 gap-2 text-center text-[11px] text-[#9aa6c2]">
          <div className="rounded-xl bg-[#18233f] px-1.5 py-3">{MONTHS[hot.month]} heats up<b className="block text-2xl text-[#f6efe2]">{hot.days}</b>days</div>
          <div className="rounded-xl bg-[#18233f] px-1.5 py-3">Biggest: {hotTop[0]}<b className="block text-2xl text-[#f6efe2]">{hotTop[1]}</b>in {MONTHS[hot.month]}</div>
          <div className="rounded-xl bg-[#18233f] px-1.5 py-3">Factory sale peak<b className="block text-2xl text-[#f6efe2]">{MONTHS[facPeak]}</b>index {facFull[facPeak]}</div>
        </div>
      </div>

      <div className="rounded-2xl border border-[#26345a] bg-[#121b31] p-4 order-9 lg:order-none">
        <p className="text-[10px] uppercase tracking-[0.16em] text-[#9aa6c2]">Coming up</p>
        {[1, 2, 3].map((k) => {
          const m = (sel + k) % 12;
          return (
            <div key={k} className="flex items-center gap-3 border-t border-[#26345a] py-2.5 first:border-t-0">
              <div className="w-8 text-center text-2xl">{MONTH_EMOJI[m]}</div>
              <div>
                <b>{MONTHS_FULL[m]}</b> <span className="text-[#9aa6c2]">· {HEAT[m]}</span>
                <div className="text-xs text-[#9aa6c2]">{ranked(m).slice(0, 2).map((x) => x[0]).join(" · ")}</div>
              </div>
            </div>
          );
        })}
      </div>
      </div>

      <div className="contents lg:flex lg:flex-col lg:gap-4">

      <div className="rounded-2xl border p-4 order-5 lg:order-none" style={{ borderColor: alertStyle.color, background: alertStyle.bg }}>
        <div className="flex items-center justify-between gap-2">
          <p className="text-[10px] uppercase tracking-[0.16em] text-[#9aa6c2]">⏰ Action alert · {MONTHS_FULL[sel]}{sel === now.getMonth() ? " (now)" : ""}</p>
          <span className="rounded-full px-2.5 py-0.5 text-[10px] font-extrabold tracking-widest text-[#0a1020]" style={{ background: alertStyle.color }}>{alertStyle.label}</span>
        </div>
        <h3 className="mt-2 text-lg font-bold leading-snug">{alert.headline}</h3>
        <p className="mt-1 text-sm text-[#c8c1b3]">{alert.why}</p>
        <div className="mt-3">
          {alert.actions.map((a, i) => (
            <Link key={i} href={a.href} className="mt-1.5 flex items-center gap-3 rounded-xl bg-[#0a1020]/60 px-3 py-2.5">
              <span className="grid h-6 w-6 flex-none place-items-center rounded-full text-xs font-extrabold text-[#0a1020]" style={{ background: alertStyle.color }}>{i + 1}</span>
              <span className="min-w-0 flex-1 text-sm font-semibold">{a.text}</span>
              <span className="flex-none text-[#ffd27a]">›</span>
            </Link>
          ))}
        </div>
        <Link href="/marketing/calendar" className="mt-3 mb-0 block rounded-xl bg-gradient-to-r from-[#ffd27a] to-[#ff7a4d] px-3 py-2.5 text-center text-sm font-bold text-[#111]">📅 Open the posting calendar →</Link>
        <button onClick={() => setSel((sel + 1) % 12)} className="mt-3 w-full rounded-xl border border-white/15 px-3 py-2 text-left text-xs text-[#c8c1b3]">
          <b className="text-white">Next: {MONTHS_FULL[(sel + 1) % 12]}.</b> {nextAlert.headline} →
        </button>
      </div>

      <div className="rounded-2xl border border-[#26345a] bg-[#121b31] p-4 order-5 lg:order-none">
        <div className="flex items-center justify-between">
          <p className="text-[10px] uppercase tracking-[0.16em] text-[#9aa6c2]">Missions this month</p>
          <p className="text-[10px] uppercase tracking-[0.16em] text-[#9aa6c2]">{doneCount === missions.length ? "🎉 All done" : `${doneCount} of ${missions.length} done`}</p>
        </div>
        <div className="mt-2 h-3 overflow-hidden rounded-full bg-[#26345a]">
          <div className="h-full rounded-full bg-gradient-to-r from-[#ffd27a] to-[#ff7a4d] transition-[width] duration-500" style={{ width: `${(doneCount / missions.length) * 100}%` }} />
        </div>
        <div className="mt-2">
          {missions.map((m, i) => (
            <div key={i} className="flex items-center gap-2 border-t border-[#26345a] first:border-t-0">
            <button
              role="checkbox"
              aria-checked={!!done[i]}
              onClick={(e) => toggle(i, e.currentTarget.querySelector("span") as HTMLElement)}
              className="flex min-w-0 flex-1 items-center gap-3 py-3 text-left"
            >
              <span className={`grid h-6 w-6 flex-none place-items-center rounded-lg border-2 text-sm font-extrabold transition ${done[i] ? "scale-110 border-[#22c55e] bg-[#22c55e] text-white" : "border-[#4b5b82] text-transparent"}`}>✓</span>
              <span className="min-w-0 flex-1">
                <b className={`block text-sm ${done[i] ? "text-[#9aa6c2] line-through" : ""}`}>{m.title}</b>
                {m.hint && <small className="text-[11px] text-[#9aa6c2]">{m.hint}</small>}
              </span>
            </button>
            <Link href={m.href} className="flex-none rounded-full border border-[#4b5b82] px-3 py-1 text-[11px] font-semibold text-[#ffd27a]">Go →</Link>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-[#26345a] bg-[#121b31] p-4 order-6 lg:order-none">
        <p className="text-[10px] uppercase tracking-[0.16em] text-[#9aa6c2]">🏠 Your listings in {MONTHS_FULL[sel]}</p>
        {listings.length === 0 && <p className="mt-2 text-sm text-[#9aa6c2]">No available listings yet. <Link href="/listings/new" className="text-[#ffd27a] underline">Add one</Link></p>}
        {pushNow.length > 0 && (
          <>
            <p className="mt-3 text-[10px] uppercase tracking-widest text-[#86efac]">Push now · {pushNow.length}</p>
            {pushNow.slice(0, 6).map((x) => <ListingRow key={x.l.id} l={x.l} fit={x.fit} />)}
            {pushNow.length > 6 && <p className="mt-1 text-xs text-[#9aa6c2]">+ {pushNow.length - 6} more</p>}
            <Link href="/marketing/today" className="mt-3 inline-block rounded-full bg-gradient-to-r from-[#ffd27a] to-[#ff7a4d] px-4 py-2 text-xs font-bold text-[#111]">Share today&apos;s pick →</Link>
          </>
        )}
        {prepare.length > 0 && (
          <>
            <p className="mt-4 text-[10px] uppercase tracking-widest text-[#fca5a5]">Quiet now, get ready · {prepare.length}</p>
            {prepare.slice(0, 5).map((x) => <ListingRow key={x.l.id} l={x.l} fit={x.fit} />)}
            {prepare.length > 5 && <p className="mt-1 text-xs text-[#9aa6c2]">+ {prepare.length - 5} more</p>}
          </>
        )}
        {listings.length > 0 && pushNow.length === 0 && prepare.length === 0 && <p className="mt-2 text-sm text-[#9aa6c2]">All your listings are in a steady season this month.</p>}
      </div>

      <div className="rounded-2xl border border-[#26345a] bg-[#121b31] p-4 order-8 lg:order-none">
        <p className="text-[10px] uppercase tracking-[0.16em] text-[#9aa6c2]">🏘️ When deals happen · by property type</p>
        <p className="mt-1 text-xs text-[#9aa6c2]">Real Kinta transactions 2012 to 2023. 100 = that type&apos;s normal month. Searches run about 2 months ahead of deals.</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[460px] border-separate border-spacing-y-1 text-center text-[10px]">
            <thead>
              <tr>
                <th className="w-[92px]" />
                {MONTHS.map((m, i) => (
                  <th key={m} onClick={() => setSel(i)} className={`cursor-pointer pb-1 font-semibold ${i === sel ? "text-white" : "text-[#9aa6c2]"}`}>{m[0]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {DEAL_TYPES.map((t) => (
                <tr key={t}>
                  <td className="pr-2 text-left text-[11px] font-semibold text-[#f6efe2]">
                    {t}
                    {mine[t] ? <span className="block text-[9px] font-normal text-[#ffd27a]">you have {mine[t]}</span> : null}
                  </td>
                  {DEAL_TIMING[t].map((v, i) => (
                    <td key={i} className="p-0.5">
                      <button
                        onClick={() => setSel(i)}
                        className="block h-7 w-full rounded font-extrabold text-[#0a1020]"
                        style={{ background: dealColor(v), outline: i === sel ? "2px solid #fff" : "none" }}
                        aria-label={`${t} ${MONTHS[i]} ${v}`}
                      >
                        {v}
                      </button>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-[#c8c1b3]">
          In {MONTHS_FULL[sel]}: {DEAL_TYPES.filter((t) => DEAL_TIMING[t][sel] >= 108).join(", ") || "no type is clearly strong"}
          {DEAL_TYPES.filter((t) => DEAL_TIMING[t][sel] >= 108).length === 1 ? " is strong. " : DEAL_TYPES.filter((t) => DEAL_TIMING[t][sel] >= 108).length ? " are strong. " : ". "}
          {DEAL_TYPES.filter((t) => DEAL_TIMING[t][sel] <= 90).length ? `${DEAL_TYPES.filter((t) => DEAL_TIMING[t][sel] <= 90).join(", ")} ${DEAL_TYPES.filter((t) => DEAL_TIMING[t][sel] <= 90).length === 1 ? "is" : "are"} slow.` : "Nothing is clearly slow."}
        </p>
      </div>

      <div className="rounded-2xl border border-[#26345a] bg-[#121b31] p-4 order-8 lg:order-none">
        <p className="text-[10px] uppercase tracking-[0.16em] text-[#9aa6c2]">🏁 Heat race · {MONTHS_FULL[sel]}</p>
        {ranked(sel).map(([n, v]) => (
          <div key={`${sel}-${n}`} className="mt-2.5 text-xs">
            {n}
            <div className="mt-1 h-5 overflow-hidden rounded-full bg-[#26345a]">
              <div
                className="yp-bar flex h-full items-center justify-end rounded-full pr-2 text-[11px] font-extrabold text-[#0a1020]"
                style={{ width: `${Math.min(100, Math.max(8, ((v - 60) / 70) * 100))}%`, background: colorOf(v) }}
              >
                {v}
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="rounded-2xl border border-[#26345a] bg-[#121b31] p-4 order-10 lg:order-none">
        <p className="text-[10px] uppercase tracking-[0.16em] text-[#9aa6c2]">🗓️ Your next 12 months · starting {MONTHS_FULL[now.getMonth()]} {now.getFullYear()}</p>
        {roadmap.map(({ month, alert: a }) => {
          const st = ALERT_STYLE[a.kind];
          const yr = now.getFullYear() + (month < now.getMonth() ? 1 : 0);
          return (
            <button key={month} onClick={() => setSel(month)} className={`mt-2 flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left ${month === sel ? "bg-[#18233f] ring-1 ring-white/40" : "bg-[#18233f]/60"}`}>
              <span className="w-12 flex-none text-center text-[11px] font-bold text-[#9aa6c2]">{MONTHS[month]}<small className="block text-[9px] font-normal">{yr}</small></span>
              <span className="min-w-0 flex-1">
                <b className="block text-sm leading-snug">{a.headline}</b>
                <small className="text-[11px] text-[#9aa6c2]">{a.actions[0].text}</small>
              </span>
              <span className="flex-none rounded-full px-2 py-0.5 text-[9px] font-extrabold tracking-wider text-[#0a1020]" style={{ background: st.color }}>{st.label}</span>
            </button>
          );
        })}
      </div>
      </div>
      </div>

      <p className="text-center text-[11px] text-[#9aa6c2] lg:mt-6">
        100 = a normal month. Google searches across Malaysia, last five years. Mission ticks are saved on this device only.
      </p>
    </div>
  );
}
