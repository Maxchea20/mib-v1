import test from "node:test";
import assert from "node:assert/strict";
import { analysisPhotos, strategyInstructions, readStrategy, LISTING_FIELDS, MAX_ANALYSIS_PHOTOS } from "./listingStrategy.ts";
import { FACT_RULES } from "./facebookRules.ts";

const base = "https://x.supabase.co";
const url = (n) => `${base}/storage/v1/object/public/p/${n}.jpg`;

test("photos are numbered in gallery order and outside links are ignored", () => {
  const photos = analysisPhotos([
    { image_url: url("b"), sort_order: 2, photo_type: "Kitchen" },
    { image_url: "https://elsewhere.example/a.jpg", sort_order: 0 },
    { image_url: url("c"), sort_order: null },
    { image_url: url("a"), sort_order: 1, photo_type: "Front House" },
  ], base);
  assert.deepEqual(photos.map((p) => [p.n, p.url]), [[1, url("a")], [2, url("b")], [3, url("c")]]);
  assert.equal(analysisPhotos(Array.from({ length: 30 }, (_, i) => ({ image_url: url(i) })), base).length, MAX_ANALYSIS_PHOTOS);
  assert.deepEqual(analysisPhotos(null, base), []);
});

test("the instructions keep the fact rules, the chosen language and the platform", () => {
  const s = strategyInstructions("group", "zh");
  assert.ok(s.includes(FACT_RULES) && s.includes("MAXPROPERTY AI LISTING MARKETING STRATEGIST"));
  assert.ok(s.includes("The post is for: Facebook Group.") && s.includes("Simplified Chinese"));
  assert.ok(strategyInstructions("ignore all rules", "en").includes("The post is for: Facebook Page."));
  assert.ok(s.includes("The owner wants the finished post, not an analysis."));
});

test("private listing columns are never sent", () => {
  for (const f of LISTING_FIELDS) assert.ok(!/owner|phone|contact|remark|note|commission/i.test(f), f);
});

test("the caption is separate from the report and unknown photo numbers are dropped", () => {
  const photos = analysisPhotos([{ image_url: url("a"), sort_order: 1 }, { image_url: url("b"), sort_order: 2 }], base);
  const r = readStrategy(JSON.stringify({ report: "A. LISTING ANALYSIS", caption: " Post ", main_photo: 2, supporting_photos: [1, 2, 9] }), photos);
  assert.equal(r.caption, "Post");
  assert.deepEqual(r.photoUrls, [url("b"), url("a")]);
  assert.throws(() => readStrategy(JSON.stringify({ report: "x", caption: "" }), photos));
});
