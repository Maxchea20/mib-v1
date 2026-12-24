import test from "node:test";
import assert from "node:assert/strict";
import { agoText, buildHistory, byDay, monthGrid, summariseListings } from "./postHistory.ts";

const shares = [{ property_id: 1, idea_key: null, platform: "instagram", shared_at: "2026-12-20T17:30:00Z" }];
const groupPosts = [
  { listing_id: 1, group_url: "https://www.facebook.com/groups/ipoh-homes/", status: "posted", posted_at: "2026-12-22T02:00:00Z" },
  { listing_id: 2, group_url: "https://www.facebook.com/groups/x", status: "removed", posted_at: "2026-12-23T02:00:00Z" },
  { listing_id: 3, group_url: "https://www.facebook.com/groups/y", status: "pending", posted_at: "2026-12-23T02:00:00Z" },
];
const ticks = [{ day: "2026-12-21", item_key: "reel:2", status: "posted" }, { day: "2026-12-21", item_key: "bogus", status: "posted" }];

test("Malaysia date: 17:30 UTC is already the next day", () => {
  const h = buildHistory({ shares, groupPosts: [], ticks: [] });
  assert.equal(h[0].day, "2026-12-21");
  assert.equal(h[0].time, "01:30");
  assert.equal(h[0].where, "Instagram");
});

test("group names, pending skipped, bad ticks skipped", () => {
  const h = buildHistory({ shares, groupPosts, ticks, groupNames: new Map([["https://www.facebook.com/groups/ipoh-homes/", "Ipoh Homes"]]) });
  assert.equal(h.length, 4);
  assert.ok(h.some((e) => e.where === "Facebook group: Ipoh Homes"));
  assert.ok(h.some((e) => e.where === "Facebook group: x" && e.status === "removed"));
  assert.ok(h.some((e) => e.kind === "tick" && e.listingId === 2));
  assert.deepEqual([...byDay(h).keys()].sort(), ["2026-12-21", "2026-12-22", "2026-12-23"]);
});

test("summary per listing ignores removed posts and counts places", () => {
  const h = buildHistory({ shares, groupPosts, ticks });
  const s = summariseListings(h);
  assert.deepEqual(s.map((x) => x.listingId), [1, 2]);
  assert.equal(s[0].total, 2);
  assert.deepEqual(s[0].places.sort(), ["Facebook groups", "Instagram"]);
  assert.equal(s[0].last.day, "2026-12-22");
});

test("ago text and month grid", () => {
  assert.equal(agoText("2026-12-24", "2026-12-24"), "today");
  assert.equal(agoText("2026-12-23", "2026-12-24"), "yesterday");
  assert.equal(agoText("2026-12-21", "2026-12-24"), "3 days ago");
  const g = monthGrid(2026, 11);
  assert.ok(g.every((w) => w.length === 7));
  assert.equal(g.flat().filter(Boolean).length, 31);
  assert.equal(g[0].indexOf("2026-12-01"), 1); // 1 Dec 2026 is a Tuesday
});

test("one group per listing and short places text", async () => {
  const { groupByListing, placesText } = await import("./postHistory.ts");
  const h = buildHistory({
    shares: [],
    groupPosts: [1, 2, 3].map((i) => ({ listing_id: 7, group_url: `https://www.facebook.com/groups/g${i}`, status: "posted", posted_at: `2026-12-24T0${i}:00:00Z` })),
    ticks: [],
  });
  const g = groupByListing(h);
  assert.equal(g.length, 1);
  assert.equal(g[0].items.length, 3);
  assert.equal(placesText(g[0].items), "Facebook groups ×3");
});
