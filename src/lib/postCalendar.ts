import { DAY_MS, MY_OFFSET_MS, WEEK_PLAN, isEligible, nextIdea, rankListings, startOfMyDay, type DayKind, type Idea, type PlanListing, type ShareEntry } from "./todayPlan";
import { HEAT, seasonFit } from "./yearPlan";

/*
|--------------------------------------------------------------------------
| POSTING CALENDAR (pure functions, unit-tested)
|--------------------------------------------------------------------------
|
| Fills the next weeks with what to post each day, in two lanes:
|   - Reel lane: one listing a day (the week plan says which days are ideas or rest).
|   - Groups lane: a few listings a day for the Facebook group workers.
|
| The pick for a day follows the Year plan: a listing whose type is hot in that day's month
| comes first, a listing in a quiet season waits. After that, rotation: never-shared and
| long-neglected listings first, a listing is not repeated too soon, and two listings of
| the same type are not picked for the same day when there is another choice.
| Nothing here uses AI. The same listings and history always give the same calendar.
|
| What was already posted today (share log, Facebook posts) is shown as done, and the
| later days are planned as if it had happened.
|
*/

export const GROUPS_PER_DAY_DEFAULT = 3;
export const GROUP_COOLDOWN_DAYS = 7;
export const REEL_COOLDOWN_DAYS = 3;

export type CalListing = PlanListing;

export type FbEntry = { listing_id: number | null; posted_at: string };

export type CalPick<T extends CalListing = CalListing> = {
  listing: T;
  /** Short reasons this listing was picked (season first). */
  reasons: string[];
  seasonScore: number;
  seasonCategory: string;
  /** Already posted today. */
  done: boolean;
};

export type CalDay<T extends CalListing = CalListing> = {
  /** Midnight (Malaysia time) as a UTC timestamp. */
  start: number;
  /** 0 = Monday. */
  index: number;
  /** 0 = January. */
  month: number;
  heat: number;
  kind: DayKind;
  label: string;
  isToday: boolean;
  reel: CalPick<T> | null;
  idea: { idea: Idea; done: boolean } | null;
  groups: CalPick<T>[];
};

const monthOf = (start: number) => new Date(start + MY_OFFSET_MS).getUTCMonth();

/** In-season first (the Year plan), then the usual rotation score. */
function seasonAdjust(score: number): number {
  if (score >= 104) return 25;
  if (score >= 101) return 10;
  if (score <= 92) return -15;
  return 0;
}

function pickReasons(r: { reasons: { kind: string; text: string }[] }, seasonScore: number, seasonCategory: string): string[] {
  const out: string[] = [];
  if (seasonScore >= 104) out.push(`${seasonCategory} is hot this month`);
  else if (seasonScore >= 101) out.push(`${seasonCategory} is warm this month`);
  else if (seasonScore <= 92) out.push(`Quiet season for ${seasonCategory.toLowerCase()}`);
  for (const x of r.reasons) if (x.kind !== "season" && x.kind !== "cooldown") out.push(x.text);
  return out.slice(0, 3);
}

type Scored<T extends CalListing> = { listing: T; total: number; daysSince: number | null; reasons: string[]; seasonScore: number; seasonCategory: string };

function scoreFor<T extends CalListing>(listings: T[], history: ShareEntry[], dayStart: number, month: number): Scored<T>[] {
  const withSeason = listings.map((l) => {
    const fit = seasonFit(l, month);
    return { ...l, seasonScore: fit.score, seasonCategory: fit.category };
  });
  const ranked = rankListings(withSeason, history, dayStart + 12 * 3_600_000);
  return ranked.map((r) => {
    const orig = listings.find((l) => l.id === r.listing.id) as T;
    return {
      listing: orig,
      total: r.score + seasonAdjust(r.listing.seasonScore ?? 100),
      daysSince: r.daysSince,
      reasons: pickReasons(r, r.listing.seasonScore ?? 100, r.listing.seasonCategory ?? ""),
      seasonScore: r.listing.seasonScore ?? 100,
      seasonCategory: r.listing.seasonCategory ?? "",
    };
  });
}

/** Best `n` listings, past their cool-down, different types where there is a choice. */
function pickMany<T extends CalListing>(scored: Scored<T>[], n: number, cooldown: number, exclude: Set<number>): Scored<T>[] {
  if (n <= 0) return [];
  const pool = scored.filter((s) => !exclude.has(s.listing.id));
  const ready = pool.filter((s) => s.daysSince === null || s.daysSince >= cooldown);
  const chosen: Scored<T>[] = [];
  const take = (from: Scored<T>[]) => {
    const left = [...from];
    while (chosen.length < n && left.length) {
      let bi = 0;
      let bs = -Infinity;
      left.forEach((s, i) => {
        const same = chosen.filter((c) => c.seasonCategory === s.seasonCategory).length;
        const sc = s.total - same * 20;
        if (sc > bs || (sc === bs && s.listing.id < left[bi].listing.id)) { bs = sc; bi = i; }
      });
      chosen.push(left.splice(bi, 1)[0]);
    }
  };
  take(ready);
  if (chosen.length < n) {
    // not enough listings past the cool-down: reuse the ones shared longest ago
    const rest = pool.filter((s) => !chosen.includes(s)).sort((a, b) => (b.daysSince ?? 1e9) - (a.daysSince ?? 1e9) || a.listing.id - b.listing.id);
    take(rest);
  }
  return chosen;
}

const toPick = <T extends CalListing>(s: Scored<T>, done = false): CalPick<T> => ({
  listing: s.listing, reasons: s.reasons, seasonScore: s.seasonScore, seasonCategory: s.seasonCategory, done,
});

export function buildCalendar<T extends CalListing>(opts: {
  listings: T[];
  shareHistory: ShareEntry[];
  fbHistory: FbEntry[];
  now: number;
  days?: number;
  groupsPerDay?: number;
}): CalDay<T>[] {
  const { listings, shareHistory, fbHistory, now } = opts;
  const days = opts.days ?? 28;
  const groupsPerDay = opts.groupsPerDay ?? GROUPS_PER_DAY_DEFAULT;
  const eligible = listings.filter(isEligible);
  const today0 = startOfMyDay(now);

  // Two separate rotations: reels/social (share log) and Facebook groups (Woody's post records).
  const reelHist: ShareEntry[] = [...shareHistory];
  const groupHist: ShareEntry[] = fbHistory
    .filter((f) => f.listing_id != null)
    .map((f) => ({ property_id: f.listing_id, idea_key: null, platform: "facebook", shared_at: f.posted_at }));

  const byId = new Map(listings.map((l) => [l.id, l]));
  const doneReelIds = [...new Set(shareHistory.filter((h) => h.property_id != null && (Date.parse(h.shared_at) || 0) >= today0).map((h) => h.property_id as number))];
  const ideaDoneToday = shareHistory.some((h) => h.idea_key && (Date.parse(h.shared_at) || 0) >= today0);
  const doneGroupIds = [...new Set(fbHistory.filter((f) => f.listing_id != null && (Date.parse(f.posted_at) || 0) >= today0).map((f) => f.listing_id as number))];

  const out: CalDay<T>[] = [];
  for (let d = 0; d < days; d++) {
    const start = today0 + d * DAY_MS;
    const index = (new Date(start + MY_OFFSET_MS).getUTCDay() + 6) % 7;
    const slot = WEEK_PLAN[index];
    const month = monthOf(start);
    const isToday = d === 0;
    const simulatedAt = new Date(start + 12 * 3_600_000).toISOString();

    let reel: CalPick<T> | null = null;
    let idea: CalDay<T>["idea"] = null;
    const usedToday = new Set<number>();

    // reel lane
    if (slot.kind === "listing") {
      const doneL = isToday ? doneReelIds.map((id) => byId.get(id)).find((l): l is T => !!l) : undefined;
      if (doneL) {
        const fit = seasonFit(doneL, month);
        reel = { listing: doneL, reasons: ["Posted today"], seasonScore: fit.score, seasonCategory: fit.category, done: true };
        usedToday.add(doneL.id);
      } else {
        const s = pickMany(scoreFor(eligible, reelHist, start, month), 1, REEL_COOLDOWN_DAYS, usedToday)[0];
        if (s) {
          reel = toPick(s);
          usedToday.add(s.listing.id);
          reelHist.push({ property_id: s.listing.id, idea_key: null, platform: "instagram", shared_at: simulatedAt });
        }
      }
    } else if (slot.kind === "idea") {
      const n = nextIdea(reelHist, start + 12 * 3_600_000).idea;
      idea = { idea: n, done: isToday && ideaDoneToday };
      if (!idea.done) reelHist.push({ property_id: null, idea_key: n.key, platform: "instagram", shared_at: simulatedAt });
    }

    // groups lane (Monday to Saturday)
    const groups: CalPick<T>[] = [];
    if (slot.kind !== "rest") {
      if (isToday) {
        for (const id of doneGroupIds) {
          const l = byId.get(id);
          if (!l || groups.length >= groupsPerDay) continue;
          const fit = seasonFit(l, month);
          groups.push({ listing: l, reasons: ["Posted to groups today"], seasonScore: fit.score, seasonCategory: fit.category, done: true });
          usedToday.add(l.id);
        }
      }
      const need = groupsPerDay - groups.length;
      for (const s of pickMany(scoreFor(eligible, groupHist, start, month), need, GROUP_COOLDOWN_DAYS, usedToday)) {
        groups.push(toPick(s));
        groupHist.push({ property_id: s.listing.id, idea_key: null, platform: "facebook", shared_at: simulatedAt });
      }
    }

    out.push({
      start, index, month, heat: HEAT[month], kind: slot.kind, label: slot.label, isToday, reel, idea, groups,
    });
  }
  return out;
}

/** Available listings that cannot be picked yet, and why. */
export function notReady<T extends CalListing>(listings: T[]): { listing: T; why: string }[] {
  const out: { listing: T; why: string }[] = [];
  for (const l of listings) {
    if (l.status !== "Available" || isEligible(l)) continue;
    out.push({ listing: l, why: l.is_public !== true ? "Not public on the website" : "Fewer than 3 photos" });
  }
  return out;
}
