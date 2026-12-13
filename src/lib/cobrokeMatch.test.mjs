import test from "node:test";
import assert from "node:assert/strict";
import { parseAreaSqft, inScope, evaluate, rankMatches, fmtRM } from "./cobrokeMatch.ts";

const REQ = {
  category: "Industrial", purpose: "buy", budget: 4500000, budget_min: 4500000, budget_max: 4500000,
  preferred_location: "Ipoh, Batu Gajah, Gopeng, Simpang Pulai, Chemor, Kanthan, S. Siput",
  location_keywords: ["Ipoh", "Batu Gajah", "Gopeng", "Simpang Pulai", "Chemor", "Kanthan", "S. Siput"],
  industrial_property_type: "Factory + Land", industrial_land_size_max: 2, industrial_land_size_unit: "acre", land_size_min: 1, land_size_unit: "acre",
};
const F = (o = {}) => ({ id: 1, category: "Industrial", purpose: "For Sale", price: 3000000, area: "Kanthan", city: "Chemor", title: "Semi-D factory", industrial_property_type: "Factory", land_size: "1.5 acres", ...o });

test("areas to square feet", () => {
  assert.equal(parseAreaSqft("2 acres"), 87120);
  assert.equal(parseAreaSqft("20,000 sqft"), 20000);
  assert.equal(parseAreaSqft("20 x 65 ft"), 1300);
  assert.ok(Math.abs(parseAreaSqft("500 sqm") - 5381.95) < 0.01);
  assert.ok(Math.abs(parseAreaSqft("7.96 acres") - 346737.6) < 0.1);
  assert.equal(parseAreaSqft(1, "acre"), 43560);
  assert.equal(parseAreaSqft(""), null);
  assert.equal(parseAreaSqft("abc"), null);
});

test("an industrial request only keeps industrial for-sale listings", () => {
  assert.equal(inScope(REQ, F()), true);
  assert.equal(inScope(REQ, F({ category: "Residential" })), false);
  assert.equal(inScope(REQ, F({ category: "Land" })), false);
  assert.equal(inScope(REQ, F({ purpose: "For Rent" })), false);
  assert.equal(inScope({}, F({ category: "Land" })), true);
});

test("a cheaper listing still fits a single budget; a dearer one does not", () => {
  const cheap = evaluate(REQ, F({ price: 760000 })).rows.find((r) => r.key === "budget");
  assert.equal(cheap.status, "match");
  assert.equal(cheap.wanted, "up to RM 4.5M");
  assert.equal(evaluate(REQ, F({ price: 4900000 })).rows.find((r) => r.key === "budget").status, "match"); // inside the 10% room
  assert.equal(evaluate(REQ, F({ price: 6000000 })).rows.find((r) => r.key === "budget").status, "no");
});

test("rows for the factory request: location, size, type", () => {
  const e = evaluate(REQ, F());
  const by = Object.fromEntries(e.rows.map((r) => [r.key, r.status]));
  assert.equal(by.location, "match");
  assert.equal(by.land, "match");              // 1.5 acres is between 1 and 2
  assert.equal(by.industrial_type, "match");   // "factory" is in "Factory + Land"
  assert.equal(evaluate(REQ, F({ land_size: "5 acres" })).rows.find((r) => r.key === "land").status, "no");
  assert.equal(evaluate(REQ, F({ land_size: null })).rows.find((r) => r.key === "land").status, "unknown");
  assert.equal(evaluate(REQ, F({ area: "Tambun", city: "Ipoh", title: "x" })).rows.find((r) => r.key === "location").status, "match"); // Ipoh is wanted
  assert.equal(evaluate(REQ, F({ area: "Taiping", city: "Taiping", title: "x" })).rows.find((r) => r.key === "location").status, "no");
});

test("built-up is its own row and never mixed with land", () => {
  const req = { category: "Industrial", purpose: "buy", built_up_min: 1, built_up_unit: "acre" };
  const e = evaluate(req, F({ built_up: "50,000 sqft", land_size: "0.3 acres" }));
  assert.equal(e.rows.length, 1);
  assert.equal(e.rows[0].key, "builtup");
  assert.equal(e.rows[0].status, "match"); // 50,000 sqft > 1 acre (43,560)
});

test("residential rows: type, storey, bedrooms", () => {
  const req = { category: "Residential", purpose: "buy", residential_type: "Semi-Detached", residential_storey: "Double Storey", bedrooms: 4 };
  const home = { id: 2, category: "Residential", purpose: "For Sale", title: "Bercham Semi-D 2-storey", residential_type: "Semi-D", bedrooms: 3, price: 900000 };
  const by = Object.fromEntries(evaluate(req, home).rows.map((r) => [r.key, r.status]));
  assert.equal(by.residential_type, "match");
  assert.equal(by.storey, "match");
  assert.equal(by.bedrooms, "no");
});

test("ranking and percent", () => {
  const items = [F({ id: 1, area: "Taiping", city: "Taiping" }), F({ id: 2 })].map((listing) => ({ listing, evaluated: evaluate(REQ, listing) }));
  const ranked = rankMatches(items);
  assert.equal(ranked[0].listing.id, 2);
  assert.ok(ranked[0].evaluated.percent > ranked[1].evaluated.percent);
  assert.equal(fmtRM(760000), "RM 760,000");
});

import { nearbyAsks, cleanNearby } from "./cobrokeMatch.ts";
test("nearby asks only for listings that failed on location, and answers are cleaned", () => {
  const mk = (id, area, status) => ({ listing: { id, area, city: "Ipoh" }, evaluated: { rows: [{ key: "location", label: "Location", wanted: "x", have: "y", status }], matched: 0, total: 1, percent: 0 } });
  const asks = nearbyAsks([mk(1, "Menglembu", "no"), mk(2, "Tambun", "match"), mk(3, null, "no"), mk(4, "Lahat", "no")]);
  assert.deepEqual(asks.map((a) => a.id), [1, 3, 4]);
  assert.equal(asks[0].place, "Menglembu, Ipoh");
  assert.equal(nearbyAsks([mk(1, "A", "no"), mk(2, "B", "no")], 1).length, 1);
  const clean = cleanNearby({ results: [{ id: 1, nearby: true, note: "  About 10 minutes from Ipoh  " }, { id: 4, nearby: false, note: "far" }, { id: 99, nearby: true, note: "not asked" }, null] }, [1, 3, 4]);
  assert.deepEqual(clean, { 1: "About 10 minutes from Ipoh" });
  assert.deepEqual(cleanNearby("junk", [1]), {});
});

test("land smaller than the building they want is a cross, with plain sizes", () => {
  const req = { category: "Industrial", purpose: "buy", industrial_land_size_max: 2, industrial_land_size_unit: "acre", built_up_min: 1, built_up_unit: "acre" };
  const e = evaluate(req, F({ land_size: "29,364", built_up: "10,000" }));
  const land = e.rows.find((r) => r.key === "land");
  const built = e.rows.find((r) => r.key === "builtup");
  assert.equal(land.status, "no");
  assert.match(land.note, /smaller than the 1 acre building/);
  assert.equal(land.have, "29,364 sqft (0.67 acres)");
  assert.equal(built.status, "no");
  assert.equal(built.have, "10,000 sqft");
  // big enough land and building: both tick
  const ok = evaluate(req, F({ land_size: "1.5 acres", built_up: "50,000 sqft" }));
  assert.deepEqual(ok.rows.map((r) => r.status), ["match", "match"].concat(ok.rows.slice(2).map((r) => r.status)));
});
