import test from "node:test";
import assert from "node:assert/strict";
import { localizeListing, valueText, valueListText, AREA_UNIT } from "./localize.ts";
import { sizeText, unitsIn } from "./format.ts";

const L = (o = {}) => ({
  id: 1, title: "Factory for sale", headline: "Short English summary", description: "English description", highlights: ["High ceiling"],
  title_ms: null, title_zh: null, description_ms: null, description_zh: null, highlights_ms: null, highlights_zh: null, ...o,
});

test("English is returned untouched", () => {
  const l = L({ title_ms: "Kilang dijual" });
  assert.equal(localizeListing(l, "en"), l);
});

test("BM and Chinese use their translation, field by field", () => {
  const l = L({ title_ms: "Kilang dijual", description_ms: "Penerangan", highlights_ms: ["Siling tinggi"], title_zh: "出售工厂", description_zh: "描述", highlights_zh: ["高天花板"] });
  const ms = localizeListing(l, "ms");
  assert.equal(ms.title, "Kilang dijual");
  assert.equal(ms.description, "Penerangan");
  assert.deepEqual(ms.highlights, ["Siling tinggi"]);
  assert.equal(ms.headline, null);
  assert.equal(localizeListing(l, "zh").title, "出售工厂");
});

test("anything not translated falls back to English, never blank", () => {
  const l = L({ title_ms: "  ", description_ms: null, highlights_ms: [" ", ""] });
  const ms = localizeListing(l, "ms");
  assert.equal(ms.title, "Factory for sale");
  assert.equal(ms.description, "English description");
  assert.deepEqual(ms.highlights, ["High ceiling"]);
  assert.equal(ms.headline, "Short English summary");
  // a partly translated listing: title only
  assert.equal(localizeListing(L({ title_zh: "出售工厂" }), "zh").description, "English description");
});

test("fixed values are translated, with underscores and capitals handled", () => {
  assert.equal(valueText("Freehold", "ms"), "Pegangan Bebas");
  assert.equal(valueText("leasehold", "zh"), "租赁地契");
  assert.equal(valueText("fully_furnished", "ms"), "Berperabot penuh");
  assert.equal(valueText("North East", "zh"), "东北");
  assert.equal(valueText("Detached factory", "ms"), "Kilang berasingan");
  assert.equal(valueText("2.5-storey Terraced House", "zh"), "2.5层排屋");
  assert.equal(valueText("1-storey Terraced House", "ms"), "Rumah teres 1 tingkat");
  assert.equal(valueText("Freehold", "en"), "Freehold");
});

test("an unknown value is shown as written, and empty stays empty", () => {
  assert.equal(valueText("Something New", "ms"), "Something New");
  assert.equal(valueText(null, "zh"), "");
  assert.equal(valueText("  ", "ms"), "");
  assert.equal(valueListText(["Factory", "Corner Lot"], "ms"), "Kilang · Lot sudut");
  assert.equal(valueListText([null, "Shop"], "zh"), "店屋");
});

test("units of size follow the language", () => {
  assert.deepEqual(AREA_UNIT, { en: "sqft", ms: "kps", zh: "平方英尺" });
  assert.equal(sizeText("21700"), "21,700 sqft");
  assert.equal(sizeText("21700", "ms"), "21,700 kps");
  assert.equal(sizeText("21700", "zh"), "21,700 平方英尺");
  assert.equal(sizeText("21,700 sqft", "ms"), "21,700 kps");
  assert.equal(unitsIn("1 acre", "ms"), "1 ekar");
  assert.equal(unitsIn("2.5 acres", "zh"), "2.5 英亩");
  assert.equal(unitsIn("1 acre", "en"), "1 acre");
  assert.equal(sizeText("", "ms"), null);
});
