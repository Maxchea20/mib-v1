import test from "node:test";
import assert from "node:assert/strict";
import { analysisPhotos, strategyInstructions, readStrategy, postProblem, LISTING_FIELDS, MAX_ANALYSIS_PHOTOS } from "./listingStrategy.ts";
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

test("a post that is only an opening line is caught, a full one is not", () => {
  const l = { price: 800000, area: "Panorama Lapangan Perdana", city: "Ipoh", title: "Lapangan Perdana, Ipoh | Freehold Corner Semi-Detached House" };
  assert.equal(postProblem("Ipoh 只需 RM800,000?", "zh", l).short, true);
  const zh = "Lapangan Perdana, Ipoh 永久地契三层角头半独立式住宅出售，RM800,000。这间全新三层角头半独立式住宅，设有5间卧室、5间浴室，另有独立干厨房与湿厨房，适合需要多房间的家庭。角头地段3,972 sqft，可停放3辆车。欢迎 WhatsApp 预约看屋。";
  assert.equal(postProblem(zh, "zh", l), null);
  const en = "Need more room for the family? This corner semi-detached house in Lapangan Perdana has 5 bedrooms and 5 bathrooms, separate wet and dry kitchens and parking for 3 cars, on a 3,972 sqft freehold corner lot. WhatsApp to arrange a viewing. ";
  assert.deepEqual(postProblem(en, "en", l), { short: false, missing: ["price"] });
  for (const p of ["RM800,000", "RM 800000", "RM800k", "RM0.8 million", "80万"]) assert.equal(postProblem(en + p, "en", l), null, p);
  assert.deepEqual(postProblem(en + "RM1,800,000", "en", l).missing, ["price"]);
  assert.deepEqual(postProblem(en.replace("Lapangan Perdana", "town") + "RM800,000", "en", l).missing, ["location"]);
  assert.equal(postProblem(en, "en", { price: null, area: null, title: null }), null);
});
