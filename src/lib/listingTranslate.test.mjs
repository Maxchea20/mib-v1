import test from "node:test";
import assert from "node:assert/strict";
import { sourceOf, sourceHash, hasContent, translationState, needsTranslation, parseTranslation, updateFor } from "./listingTranslate.ts";

const ROW = { title: "Factory for sale, Ipoh", description: "Line 1\nLine 2", highlights: ["High ceiling", " ", "Corner lot"] };
const GOOD = { ms: { title: "Kilang dijual, Ipoh", description: "Baris 1\nBaris 2", highlights: ["Siling tinggi", "Lot sudut"] }, zh: { title: "出售工厂，怡保", description: "第一行\n第二行", highlights: ["高天花板", "转角单位"] } };

test("source drops empty highlights and trims", () => {
  assert.deepEqual(sourceOf(ROW), { title: "Factory for sale, Ipoh", description: "Line 1\nLine 2", highlights: ["High ceiling", "Corner lot"] });
  assert.equal(hasContent(sourceOf({})), false);
  assert.equal(hasContent(sourceOf({ highlights: ["x"] })), true);
});

test("the hash changes when the English changes", () => {
  const a = sourceHash(sourceOf(ROW));
  assert.equal(a, sourceHash(sourceOf({ ...ROW })));
  assert.notEqual(a, sourceHash(sourceOf({ ...ROW, title: "Factory for rent, Ipoh" })));
  assert.match(a, /^[0-9a-f]{8}$/);
});

test("state: empty, none, partial, done, stale", () => {
  assert.equal(translationState({}), "empty");
  assert.equal(translationState(ROW), "none");
  const done = { ...ROW, ...updateFor(parseTranslation(JSON.stringify(GOOD), sourceOf(ROW)), sourceOf(ROW)) };
  assert.equal(translationState(done), "done");
  assert.equal(needsTranslation(done), false);
  assert.equal(translationState({ ...done, title: "Factory for rent, Ipoh" }), "stale");
  assert.equal(needsTranslation({ ...done, title: "Factory for rent, Ipoh" }), true);
  assert.equal(translationState({ ...done, description_zh: null }), "partial");
  assert.equal(needsTranslation(ROW), true);
});

test("a good reply is accepted, also inside a code fence or with chatter around it", () => {
  const src = sourceOf(ROW);
  assert.deepEqual(parseTranslation(JSON.stringify(GOOD), src), GOOD);
  assert.deepEqual(parseTranslation("```json\n" + JSON.stringify(GOOD) + "\n```", src), GOOD);
  assert.deepEqual(parseTranslation("Here you go: " + JSON.stringify(GOOD) + " Done.", src), GOOD);
});

test("bad replies are rejected, so nothing wrong is saved", () => {
  const src = sourceOf(ROW);
  assert.equal(parseTranslation("not json", src), null);
  assert.equal(parseTranslation("", src), null);
  // missing highlight (count must match)
  assert.equal(parseTranslation(JSON.stringify({ ...GOOD, ms: { ...GOOD.ms, highlights: ["Siling tinggi"] } }), src), null);
  // missing title
  assert.equal(parseTranslation(JSON.stringify({ ...GOOD, ms: { ...GOOD.ms, title: "" } }), src), null);
  // Chinese that is not Chinese
  assert.equal(parseTranslation(JSON.stringify({ ...GOOD, zh: { ...GOOD.zh, title: "Factory for sale, Ipoh" } }), src), null);
  // too long
  assert.equal(parseTranslation(JSON.stringify({ ...GOOD, ms: { ...GOOD.ms, description: "x".repeat(9000) } }), src), null);
  // one language missing
  assert.equal(parseTranslation(JSON.stringify({ ms: GOOD.ms }), src), null);
});

test("a listing with only a title translates fine, and empty fields stay empty", () => {
  const src = sourceOf({ title: "Shop lot, Ipoh" });
  const t = parseTranslation(JSON.stringify({ ms: { title: "Lot kedai, Ipoh", description: "", highlights: [] }, zh: { title: "店铺，怡保", description: "", highlights: [] } }), src);
  assert.ok(t);
  const u = updateFor(t, src, new Date("2026-12-08T00:00:00Z"));
  assert.equal(u.title_ms, "Lot kedai, Ipoh");
  assert.equal(u.description_ms, null);
  assert.equal(u.highlights_zh, null);
  assert.equal(u.translated_at, "2026-12-08T00:00:00.000Z");
  assert.equal(u.translated_hash, sourceHash(src));
});
