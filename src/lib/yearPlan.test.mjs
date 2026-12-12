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
