/*
|--------------------------------------------------------------------------
| THE SAME LISTING ONLY ONCE IN 14 DAYS (pure, unit-tested)
|--------------------------------------------------------------------------
|
| Once a listing has gone out to Facebook groups, it is locked for 14 days, so groups do not see it twice
| (spam). Waiting and scheduled jobs count too, on the day they will go out. The profile (Woody) and the
| page (Patty) each have their own lock: they post to different language groups (see languageRule.ts).
|
*/

import { POSTER_LABEL, type Posting } from "./languageRule";
import type { PostAs } from "./workerRoles";

export const LOCK_DAYS = 14;
const LOCK_MS = LOCK_DAYS * 86_400_000;

export type RepeatLock = { by: PostAs; last: number; until: number; waiting: boolean };

/** The lock that stops this poster from posting the listing at this time, or null when it is free. */
export function repeatLock(postings: Posting[], by: PostAs, target: number): RepeatLock | null {
  let last: { at: number; waiting: boolean } | null = null;
  let clash = false;
  for (const p of postings) {
    if (p.by !== by) continue;
    const time = p.goesOutAt ?? p.at;
    const at = time ? Date.parse(time) : NaN;
    if (!Number.isFinite(at)) continue;
    if (Math.abs(target - at) < LOCK_MS) clash = true;
    if (!last || at > last.at) last = { at, waiting: Boolean(p.waiting) };
  }
  return clash && last ? { by, last: last.at, until: last.at + LOCK_MS, waiting: last.waiting } : null;
}

const WHEN = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kuala_Lumpur" });

/** Plain words for the screen and the server's answer. */
export function lockText(lock: RepeatLock): string {
  const what = lock.waiting ? `has this listing waiting to go out on ${WHEN.format(lock.last)}` : `last posted this listing on ${WHEN.format(lock.last)}`;
  return `Locked to avoid spam: ${POSTER_LABEL[lock.by]} ${what}. It can go out again from ${WHEN.format(lock.until)} (${LOCK_DAYS} days).`;
}
