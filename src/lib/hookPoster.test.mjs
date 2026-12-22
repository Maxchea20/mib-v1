import test from "node:test";
import assert from "node:assert/strict";
import { priceHeadline, suggestFromListing, normalizeInput, buildPrompt, expectedTexts, missingTexts, CONTACT, POSTER_SIZE } from "./hookPoster.ts";

test("input is cleaned and limited", () => {
  const i = normalizeInput({ style: "bogus", headline: "  Freehold   vs   Leasehold  ", points: ["a", "", "b", "c", "d"], hasPhoto: 1 });
  assert.equal(i.style, "question");
  assert.equal(i.headline, "Freehold vs Leasehold");
  assert.deepEqual(i.points, ["a", "b", "c"]);
  assert.equal(i.hasPhoto, true);
});

test("the prompt carries the exact words, the contact and the safe areas", () => {
  const i = normalizeInput({ style: "price", headline: "RM1.8M", kicker: "TAMAN GOLF, IPOH", points: ["PRIVATE LIFT", "GOLF VIEW"], hasPhoto: true });
  const p = buildPrompt(i);
  for (const t of ["RM1.8M", "TAMAN GOLF, IPOH", "PRIVATE LIFT", "GOLF VIEW", CONTACT.phone, CONTACT.action]) assert.ok(p.includes(`"${t}"`) || p.includes(t), t);
  assert.ok(p.includes("SAFE AREAS"));
  assert.ok(p.includes("Never draw any other person"));
  assert.ok(p.includes("REAL property"));
  assert.equal(POSTER_SIZE, "1152x2048");
});

test("a topic poster without a photo asks for a generic background", () => {
  const p = buildPrompt(normalizeInput({ style: "explainer", headline: "ZONING 101", points: ["LIGHT", "MEDIUM", "HEAVY"], hasPhoto: false }));
  assert.ok(p.includes("generic"));
  assert.ok(!p.includes("REAL property"));
});

test("the text check finds words that are missing", () => {
  const exp = expectedTexts(normalizeInput({ headline: "RM1.8M", points: ["GOLF VIEW"] }));
  assert.deepEqual(missingTexts(exp, "rm1.8m  golf view ask max 016-5210993"), []);
  assert.deepEqual(missingTexts(exp, "RM1.6M GOLF VIEW ASK MAX 016-5210993"), ["RM1.8M"]);
});

test("price headline and first guess from a listing", () => {
  assert.equal(priceHeadline(1800000), "RM1.8M");
  assert.equal(priceHeadline("RM 2,000,000"), "RM2M");
  assert.equal(priceHeadline(450000), "RM450K");
  assert.equal(priceHeadline(null), "");
  const l = { price: 1800000, area: "Taman Golf", city: "Ipoh", property_sub_type: "Semi-Detached", bedrooms: "5", bathrooms: "5", built_up: "4,700 sqft", tenure: "Freehold" };
  const p = suggestFromListing(l, "price");
  assert.equal(p.headline, "RM1.8M");
  assert.equal(p.kicker, "TAMAN GOLF");
  assert.deepEqual(p.points, ["5 BEDS | 5 BATHS", "4,700 SQFT", "FREEHOLD"]);
  assert.equal(suggestFromListing(l, "question").headline, "SEMI-DETACHED IN TAMAN GOLF?");
});
