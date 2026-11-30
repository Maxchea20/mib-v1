import test from "node:test";
import assert from "node:assert/strict";
import { chooseDesign, cleanLine, factItems, headlineFor, PALETTES, SUPPORT_SLOTS } from "./posterDesign.ts";

test("a good answer is kept", () => {
  const d = chooseDesign({ palette: "forest", layout: "mosaic", headline: "Golf View Semi-D", hero: 2, support: [4, 1, 3, 0, 5] }, 8);
  assert.equal(d.palette.name, "forest");
  assert.equal(d.layout, "mosaic");
  assert.equal(d.hero, 2);
  assert.deepEqual(d.support, [4, 1, 3, 0]);
  assert.equal(d.headline, "Golf View Semi-D");
});
test("nonsense falls back to safe defaults", () => {
  const d = chooseDesign("hello", 5, 1);
  assert.equal(d.palette, PALETTES[0]);
  assert.equal(d.layout, "hero");
  assert.equal(d.hero, 1);
  assert.equal(d.support.length, SUPPORT_SLOTS.hero);
  assert.ok(!d.support.includes(1));
  assert.equal(d.headline, null);
});
test("photos that do not exist, repeats and the hero are dropped from support", () => {
  const d = chooseDesign({ hero: 99, support: [0, 0, 7, -1, 1.5, 2, "3"] }, 4, 0);
  assert.equal(d.hero, 0);
  assert.deepEqual(d.support, [2, 1, 3]);
});
test("fewer photos than slots is fine", () => {
  const d = chooseDesign({ layout: "mosaic" }, 2);
  assert.deepEqual(d.support, [1]);
});
test("headline: no prices, links or long text", () => {
  assert.equal(cleanLine("Luxury Semi-D"), "Luxury Semi-D");
  assert.equal(cleanLine("Only RM 1,800,000 now"), null);
  assert.equal(cleanLine("see https://x.y"), null);
  assert.equal(cleanLine("x".repeat(60)), null);
  assert.equal(cleanLine(5), null);
});
test("facts come from the listing only", () => {
  const f = factItems({ id: 1, bedrooms: 6, bathrooms: 5, built_up: "4700", land_size: "4,130 sqft", tenure: "Leasehold" });
  assert.deepEqual(f.map((x) => `${x.label}=${x.value}`), ["Bedrooms=6", "Bathrooms=5", "Built-up=4700 sqft", "Land=4,130 sqft", "Tenure=Leasehold"]);
  assert.deepEqual(factItems({ id: 2 }), []);
});
test("headline falls back to the listing title, then the place", () => {
  assert.equal(headlineFor({ headline: null }, { title: "Taman Golf Semi-D", area: "Taman Golf" }), "Taman Golf Semi-D");
  assert.equal(headlineFor({ headline: null }, { title: "", area: "Taman Golf", city: "Ipoh" }), "Taman Golf, Ipoh");
  assert.equal(headlineFor({ headline: "Golf View" }, { title: "x" }), "Golf View");
});
