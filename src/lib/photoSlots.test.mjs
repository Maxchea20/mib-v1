import test from "node:test";
import assert from "node:assert/strict";
import { PHOTO_SLOTS, MAX_SLOTS } from "./photoSlots.ts";

test("every kind of property has 20 different photo slots", () => {
  for (const [cat, slots] of Object.entries(PHOTO_SLOTS)) {
    assert.equal(slots.length, MAX_SLOTS, cat);
    assert.equal(new Set(slots).size, slots.length, `${cat} has a repeated slot`);
  }
});
test("the first slot of each kind is still the cover", () => {
  assert.deepEqual(Object.values(PHOTO_SLOTS).map((s) => s[0]), ["Front House", "Shop Front", "Factory Front", "Front View"]);
});
