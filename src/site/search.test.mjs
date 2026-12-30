import test from "node:test";
import assert from "node:assert/strict";
import { isDetailed, landSqft, matchesText, normalPurpose, parseCriteria, placesFor, searchHref, searchListings } from "./search.ts";
import { searchWords } from "./searchText.ts";

const L = (o) => ({ id: 1, title: "House", category: "Residential", purpose: "For Sale", price: 500000, city: "Ipoh", state: "Perak",
  area: "Taman Canning", property_type: "Bungalow / Villa", property_sub_type: null, land_type: null, bedrooms: 4, land_size: "4000", tenure: "Freehold", ...o });
const ids = (list, c) => searchListings(list, c).map((l) => l.id);

test("older listings saved as Sell count as For Sale", () => {
  assert.equal(normalPurpose("Sell"), "For Sale");
  assert.equal(normalPurpose("Rent"), "For Rent");
  assert.equal(normalPurpose("For Sale"), "For Sale");
  assert.equal(normalPurpose(null), null);
  assert.deepEqual(ids([L({ purpose: "Sell" })], { purpose: "For Sale" }), [1]);
});

test("the address is checked", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(parseCriteria({ purpose: "x", category: "Secret", min: "abc", max: "-5", beds: "0", tenure: "x", sort: "x" }))), {});
  const c = parseCriteria({ category: "Residential|Bungalow / Villa", min: "900000", max: "300000", area: "Tiger Lane" });
  assert.equal(c.category, "Residential");
  assert.equal(c.type, "Bungalow / Villa");
  assert.equal(c.min, 300000);            // the wrong way round is put right
  assert.equal(c.max, 900000);
  assert.equal(c.purpose, "For Sale");    // a price without buy/rent is a sale price
  assert.equal(c.area, "tigerlane");
  assert.equal(parseCriteria({ q: ["a", "b"] }).q, "a");
});

test("a search survives being written to the address and read back", () => {
  const c = parseCriteria({ q: "corner lot", purpose: "For Rent", category: "Industrial|Factory", area: "Bercham", min: "1000", max: "5000", beds: "3", size: "43560", tenure: "Leasehold", sort: "low" });
  const url = new URL(searchHref("/ms", c), "https://x.my");
  assert.equal(url.pathname, "/ms/industrial");
  assert.deepEqual({ ...parseCriteria(Object.fromEntries(url.searchParams)), category: "Industrial" }, c);
  assert.equal(searchHref("", {}), "/");
  assert.equal(searchHref("/zh", { purpose: "For Sale" }), "/zh?purpose=For+Sale");
});

test("price, bedrooms, tenure, area and type", () => {
  const list = [L({}), L({ id: 2, price: 900000, bedrooms: 3, tenure: "Leasehold", area: "TigerLane" }), L({ id: 3, price: null, bedrooms: null, area: "Tiger Lane", property_type: "Condominium" })];
  assert.deepEqual(ids(list, { max: 500000 }), [1]);
  assert.deepEqual(ids(list, { min: 500001 }), [2]);
  assert.deepEqual(ids(list, { beds: 4 }), [1]);
  assert.deepEqual(ids(list, { tenure: "Leasehold" }), [2]);
  assert.deepEqual(ids(list, { area: "tigerlane" }), [2, 3]);
  assert.deepEqual(ids(list, { area: "ipoh" }), [1, 2, 3]);
  assert.deepEqual(ids(list, { category: "Residential", type: "Condominium" }), [3]);
  assert.deepEqual(ids(list, { sort: "low" }), [1, 2, 3]);
  assert.deepEqual(ids(list, { sort: "high" }), [2, 1, 3]);
});

test("land size: sqft, acres, and a bare small number is acres", () => {
  assert.equal(landSqft("29,364"), 29364);
  assert.equal(landSqft("25.5"), 25.5 * 43560);
  assert.equal(landSqft("2 acres"), 87120);
  assert.equal(landSqft("5000 sqft"), 5000);
  assert.equal(landSqft(""), null);
  assert.deepEqual(ids([L({ land_size: "87120" }), L({ id: 2 })], { size: 43560 }), [1]);
});

test("keywords: other languages, joined words, filler words", () => {
  assert.equal(matchesText(L({}), "Canning Garden house for sale"), true);
  assert.equal(matchesText(L({}), "rumah untuk dijual di ipoh"), true);
  assert.equal(matchesText(L({}), "怡保"), true);
  assert.equal(matchesText(L({ area: "Tiger Lane" }), "tigerlane"), true);
  assert.equal(matchesText(L({}), "factory"), false);
  assert.equal(matchesText(L({ area: "Highlands" }), "land"), false);
  assert.equal(matchesText(L({}), "canning bercham"), false);
});

test("places: one entry per place, towns not repeated as areas", () => {
  const p = placesFor([L({}), L({ area: "TigerLane" }), L({ area: "Tiger Lane" }), L({ area: "Ipoh" }), L({ area: "", city: null })]);
  assert.deepEqual(p.towns, [{ key: "ipoh", name: "Ipoh", count: 4 }]);
  assert.deepEqual(p.areas.map((a) => [a.name, a.count]), [["Taman Canning", 1], ["Tiger Lane", 2]]);
});

test("buy or rent alone keeps the normal home page", () => {
  assert.equal(isDetailed({ purpose: "For Sale" }), false);
  assert.equal(isDetailed({ area: "ipoh" }), true);
});

test("every language has every word", () => {
  const keys = Object.keys(searchWords("en")).sort();
  for (const lang of ["ms", "zh"]) {
    assert.deepEqual(Object.keys(searchWords(lang)).sort(), keys);
    for (const v of Object.values(searchWords(lang))) assert.ok(v.trim());
  }
});
