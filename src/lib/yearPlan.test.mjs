import test from "node:test";
import assert from "node:assert/strict";
import { HEAT, CATEGORIES, levelOf, pushAndEase, nextHot, missionsFor, ranked } from "./yearPlan.ts";

test("every category has 12 months", () => {
  assert.equal(HEAT.length, 12);
  for (const a of Object.values(CATEGORIES)) assert.equal(a.length, 12);
});
test("levels", () => {
  assert.equal(levelOf(105).key, "hot");
  assert.equal(levelOf(101).key, "warm");
  assert.equal(levelOf(95).key, "mild");
  assert.equal(levelOf(93).key, "cool");
});
test("ranked is sorted high to low", () => {
  const r = ranked(4);
  for (let i = 1; i < r.length; i++) assert.ok(r[i - 1][1] >= r[i][1]);
});
test("pushAndEase never empty push", () => {
  for (let m = 0; m < 12; m++) assert.ok(pushAndEase(m).push.length > 0);
});
test("nextHot wraps into next year", () => {
  const r = nextHot(new Date(2026, 11, 12));
  assert.equal(r.month, 1); // Feb 105 is the next hot month after Dec
  assert.ok(r.days > 40 && r.days < 70);
});
test("five missions", () => {
  assert.equal(missionsFor(11).length, 5);
});

import { trendCategoryFor, seasonFit, seasonBoost, myMonth } from "./yearPlan.ts";

test("listings map to the right trend row", () => {
  assert.equal(trendCategoryFor({ category: "Residential", purpose: "For Sale" }), "Houses and land");
  assert.equal(trendCategoryFor({ category: "Residential", purpose: "For Rent" }), "Rentals");
  assert.equal(trendCategoryFor({ category: "Industrial", purpose: "For Sale" }), "Factory sales");
  assert.equal(trendCategoryFor({ category: "Industrial", purpose: "For Rent" }), "Factory rentals");
  assert.equal(trendCategoryFor({ category: "Industrial", property_sub_type: "Industrial Land" }), "Industrial land");
  assert.equal(trendCategoryFor({ category: "Commercial", purpose: "For Rent", property_sub_type: "Office" }), "Offices");
  assert.equal(trendCategoryFor({ category: "Commercial", purpose: "For Rent", property_sub_type: "Shop" }), "Shop rentals");
  assert.equal(trendCategoryFor({ category: "Commercial", purpose: "For Sale" }), "Commercial property");
  assert.equal(trendCategoryFor({ category: "Land", land_type: "Industrial" }), "Industrial land");
  assert.equal(trendCategoryFor({ category: "Land", land_type: "Agricultural" }), "Houses and land");
  assert.equal(trendCategoryFor({}), "Houses and land");
});
test("seasonFit finds the best month", () => {
  const f = seasonFit({ category: "Industrial", purpose: "For Sale" }, 0); // Jan 77, peak May 121
  assert.equal(f.score, 77);
  assert.equal(f.level, "cool");
  assert.equal(f.bestMonth, 4);
  assert.equal(f.monthsToBest, 4);
  assert.equal(seasonFit({ category: "Industrial", purpose: "For Sale" }, 4).monthsToBest, 0);
});
test("seasonBoost and myMonth", () => {
  assert.equal(seasonBoost(110), 20);
  assert.equal(seasonBoost(102), 8);
  assert.equal(seasonBoost(95), 0);
  assert.equal(myMonth(Date.UTC(2026, 11, 31, 17, 0)), 0); // 01:00 on 1 Jan in Malaysia
});
