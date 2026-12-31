/*
|--------------------------------------------------------------------------
| POSTING LIMITS FOR FACEBOOK GROUPS (pure, unit-tested)
|--------------------------------------------------------------------------
|
|   1. One listing goes to at most 30 groups at a time.
|   2. A group that got the listing cannot get the SAME listing again for 14 days. Other groups still can.
|   3. A listing goes out once a day: its remaining groups wait until another day.
|   4. At most 3 listings a day, with at least 4 hours between their start times.
|
| Waiting and scheduled jobs count too, at the time they will go out. The profile (Woody) and the page
| (Patty) are counted separately. Days are Malaysian days.
|
*/

import { groupKey, POSTER_LABEL, type Posting } from "./languageRule";
import type { PostAs } from "./workerRoles";

export const MAX_GROUPS = 30;
export const LOCK_DAYS = 14;
export const LISTINGS_PER_DAY = 3;
export const GAP_HOURS = 4;

const HOUR_MS = 3_600_000;
const LOCK_MS = LOCK_DAYS * 24 * HOUR_MS;
const GAP_MS = GAP_HOURS * HOUR_MS;

const WHEN = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kuala_Lumpur" });
const DAY = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", timeZone: "Asia/Kuala_Lumpur" });
export const dayText = (at: number): string => DAY.format(at);

/** The Malaysian day (UTC+8, no summer time) as a number. */
const myDay = (at: number): number => Math.floor((at + 8 * HOUR_MS) / (24 * HOUR_MS));

/** Groups that cannot get this listing at this time, each with the moment it is free again. */
export function lockedGroups(postings: Posting[], by: PostAs, target: number): Map<string, number> {
  const locked = new Map<string, number>();
  for (const p of postings) {
    if (p.by !== by) continue;
    const time = p.goesOutAt ?? p.at;
    const at = time ? Date.parse(time) : NaN;
    if (!Number.isFinite(at) || Math.abs(target - at) >= LOCK_MS) continue;
    const key = groupKey(p.groupUrl);
    if (key) locked.set(key, Math.max(locked.get(key) ?? 0, at + LOCK_MS));
  }
  return locked;
}

/** One group post, sent or waiting, of any listing. */
export type DayPost = { listingId: number; by: PostAs; at: number };

/** Why this listing cannot go out at this time, in plain words, or null when it can. */
export function dayLimit(posts: DayPost[], by: PostAs, listingId: number, target: number): string | null {
  // One start time per listing per day: the first of its group posts.
  const starts = new Map<string, DayPost>();
  for (const p of posts) {
    if (p.by !== by || !Number.isFinite(p.at)) continue;
    const key = `${p.listingId}/${myDay(p.at)}`;
    const first = starts.get(key);
    if (!first || p.at < first.at) starts.set(key, p);
  }

  const who = POSTER_LABEL[by].replace(/^y/, "Y");
  const sameDay = [...starts.values()].filter((p) => myDay(p.at) === myDay(target));

  if (sameDay.some((p) => p.listingId === listingId)) {
    return `${who} already has this listing on ${dayText(target)}. A listing goes out once a day: its other groups can have it on another day.`;
  }
  if (sameDay.length >= LISTINGS_PER_DAY) {
    return `${who} already has ${sameDay.length} listings on ${dayText(target)}. The limit is ${LISTINGS_PER_DAY} a day, so pick another day.`;
  }
  const near = [...starts.values()].filter((p) => Math.abs(target - p.at) < GAP_MS).sort((a, b) => b.at - a.at)[0];
  if (near) {
    return `${who} has another listing starting on ${WHEN.format(near.at)}. Leave ${GAP_HOURS} hours between listings: the next one can start from ${WHEN.format(near.at + GAP_MS)}.`;
  }
  return null;
}
