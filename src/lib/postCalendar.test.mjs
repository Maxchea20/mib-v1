import test from "node:test";
import assert from "node:assert/strict";
import { buildCalendar, notReady, dayKey, GROUP_COOLDOWN_DAYS } from "./postCalendar.ts";
import { DAY_MS } from "./todayPlan.ts";

const NOW = Date.parse("2026-12-14T04:00:00Z"); // Monday 12:00 Malaysia time
const L = (id, o = {}) => ({
  id, title: `Listing ${id}`, category: "Residential", purpose: "For Sale", price: 500000, status: "Available", is_public: true,
  property_sub_type: "Terrace", area: "Taman X", city: "Ipoh", state: "Perak", created_at: "2026-01-01T00:00:00Z", photoCount: 8, matches: 0, ...o,
});
const many = (n) => Array.from({ length: n }, (_, i) => L(i + 1));
const build = (listings, extra = {}) => buildCalendar({ listings, shareHistory: [], fbHistory: [], now: NOW, ...extra });

test("28 days from today, Monday first, Sunday is a rest day", () => {
  const c = build(many(12));
  assert.equal(c.length, 28);
  assert.equal(c[0].isToday, true);
  assert.equal(c[0].index, 0);
  const sun = c.find((d) => d.index === 6);
  assert.equal(sun.kind, "rest");
  assert.equal(sun.reel, null);
  assert.equal(sun.groups.length, 0);
});

test("tip days carry an idea and no reel listing", () => {
  const tue = build(many(12)).find((d) => d.index === 1);
  assert.ok(tue.idea);
  assert.equal(tue.reel, null);
});

test("a listing is not picked twice for the same day's reel and groups", () => {
  for (const d of build(many(12))) {
    if (!d.reel) continue;
    assert.ok(!d.groups.some((g) => g.listing.id === d.reel.listing.id));
  }
});

test("group picks respect the cool-down when there are enough listings", () => {
  const c = build(many(30), { groupsPerDay: 3 });
  const last = new Map();
  c.forEach((d, i) => {
    for (const g of d.groups) {
      if (last.has(g.listing.id)) assert.ok(i - last.get(g.listing.id) >= GROUP_COOLDOWN_DAYS);
      last.set(g.listing.id, i);
    }
  });
});

test("a type that is hot this month is picked before a quiet one", () => {
  // December: houses are warm, factory sales are very quiet (75)
  const fac = L(1, { category: "Industrial", property_sub_type: "Semi-D Factory" });
  const house = L(2);
  const c = build([fac, house]);
  assert.equal(c[0].reel.listing.id, 2);
});

test("only eligible listings are picked, and notReady explains the rest", () => {
  const ls = [L(1), L(2, { photoCount: 1 }), L(3, { is_public: false }), L(4, { status: "Sold" })];
  const c = build(ls);
  const ids = new Set(c.flatMap((d) => [d.reel?.listing.id, ...d.groups.map((g) => g.listing.id)]));
  assert.deepEqual([...ids].filter(Boolean), [1]);
  const nr = notReady(ls).map((x) => [x.listing.id, x.why]);
  assert.deepEqual(nr, [[2, "Fewer than 3 photos"], [3, "Not public on the website"]]);
});

test("what was posted today shows as done and later days plan around it", () => {
  const ls = many(30);
  const today = new Date(NOW).toISOString();
  const c = buildCalendar({
    listings: ls,
    shareHistory: [{ property_id: 3, idea_key: null, platform: "tiktok", shared_at: today }],
    fbHistory: [{ listing_id: 5, posted_at: today }],
    now: NOW,
  });
  assert.equal(c[0].reel.listing.id, 3);
  assert.equal(c[0].reel.done, true);
  assert.equal(c[0].groups[0].listing.id, 5);
  assert.equal(c[0].groups[0].done, true);
  assert.equal(c[0].groups.length, 3);
  // listing 5 is not planned for groups again within the cool-down
  for (let i = 1; i < GROUP_COOLDOWN_DAYS; i++) assert.ok(!c[i].groups.some((g) => g.listing.id === 5));
});

test("same input gives the same calendar", () => {
  const a = JSON.stringify(build(many(15)).map((d) => [d.reel?.listing.id, d.groups.map((g) => g.listing.id)]));
  const b = JSON.stringify(build(many(15)).map((d) => [d.reel?.listing.id, d.groups.map((g) => g.listing.id)]));
  assert.equal(a, b);
});

test("with few listings it still fills the days by reusing the ones shared longest ago", () => {
  const c = build(many(2), { groupsPerDay: 3 });
  assert.equal(c[0].groups.length, 1);   // the reel took one, only one other listing exists
  assert.ok(c.every((d) => d.groups.length <= 2));
});

test("date math: days are one day apart", () => {
  const c = build(many(5));
  assert.equal(c[1].start - c[0].start, DAY_MS);
});

test("a ticked pick stays on its day (even in the future) and shows its status", () => {
  const ls = many(30);
  const base = build(ls);
  const day3 = base[3];
  const pick = day3.groups[0];
  const ticks = [{ day: day3.date, item_key: pick.key, status: "scheduled" }];
  const c = build(ls, { ticks });
  const g = c[3].groups.find((x) => x.listing.id === pick.listing.id);
  assert.ok(g);
  assert.equal(g.done, true);
  assert.equal(g.source, "tick");
  assert.equal(g.status, "scheduled");
  assert.equal(c[3].groups.length, 3);
  // the same listing is not planned again soon after
  for (let i = 4; i < 3 + GROUP_COOLDOWN_DAYS; i++) assert.ok(!c[i].groups.some((x) => x.listing.id === pick.listing.id && !x.done));
});

test("a ticked reel pins that listing on its day and idea ticks pin the idea", () => {
  const ls = many(12);
  const base = build(ls);
  const reelDay = base.find((d) => d.kind === "listing" && !d.isToday);
  const ideaDay = base.find((d) => d.kind === "idea");
  const chosen = ls[ls.length - 1];
  const ticks = [
    { day: reelDay.date, item_key: `reel:${chosen.id}`, status: "posted" },
    { day: ideaDay.date, item_key: "idea:behind-the-scenes", status: "scheduled" },
  ];
  const c = build(ls, { ticks });
  assert.equal(c.find((d) => d.date === reelDay.date).reel.listing.id, chosen.id);
  assert.equal(c.find((d) => d.date === reelDay.date).reel.done, true);
  const idea = c.find((d) => d.date === ideaDay.date).idea;
  assert.equal(idea.idea.key, "behind-the-scenes");
  assert.equal(idea.done, true);
});

test("ticks from earlier days count as history for the rotation", () => {
  const ls = many(30);
  const yesterday = dayKey(Date.parse("2026-12-13T04:00:00Z"));
  const c = build(ls, { ticks: [{ day: yesterday, item_key: "groups:1", status: "posted" }] });
  for (let i = 0; i < 5; i++) assert.ok(!c[i].groups.some((g) => g.listing.id === 1));
});

test("every pick carries its tick key", () => {
  for (const d of build(many(12))) {
    if (d.reel) assert.equal(d.reel.key, `reel:${d.reel.listing.id}`);
    for (const g of d.groups) assert.equal(g.key, `groups:${g.listing.id}`);
  }
});
