import test from "node:test";
import assert from "node:assert/strict";
import { parseSqft, storeysFrom, normPlace, streetFrom, tenureKey, typeRule, tolerances, buildCompare } from "./compare.ts";

test("parseSqft reads the ways people type sizes", () => {
  assert.equal(parseSqft("1,400"), 1400);
  assert.equal(parseSqft("1400 sqft"), 1400);
  assert.equal(parseSqft(1100), 1100);
  assert.equal(parseSqft("20 x 65 ft"), 1300);
  assert.equal(parseSqft("20x65"), 1300);
  assert.equal(parseSqft("7.96 acres"), 346737.6);
  assert.equal(parseSqft("100 sqm"), 1076.39);
  assert.equal(parseSqft("1 ekar"), 43560);
  assert.equal(parseSqft(""), null);
  assert.equal(parseSqft(null), null);
  assert.equal(parseSqft("n/a"), null);
  assert.equal(parseSqft("0"), null);
});

test("storeysFrom reads the sub type", () => {
  assert.equal(storeysFrom("2-storey Terraced House"), 2);
  assert.equal(storeysFrom("1-storey Terraced House", "Terrace / Link House"), 1);
  assert.equal(storeysFrom("Double storey terrace"), 2);
  assert.equal(storeysFrom("2.5 storey house"), 2.5);
  assert.equal(storeysFrom("Bungalow"), null);
  assert.equal(storeysFrom(null), null);
});

test("normPlace expands the short forms like the database does", () => {
  assert.equal(normPlace("TMN IPOH TIMUR (FLAT)"), " TAMAN IPOH TIMUR FLAT ");
  assert.equal(normPlace("Jln Sultan Azlan Shah, Ipoh"), " JALAN SULTAN AZLAN SHAH IPOH ");
  assert.equal(normPlace(null), "  ");
});

test("streetFrom finds the street and ignores the rest", () => {
  assert.equal(streetFrom("No 5, Lebuh Perajurit 3, Taman Ipoh Timur"), " LEBUH PERAJURIT 3 ");
  assert.equal(streetFrom("Taman Maju Rapat"), null);
  assert.equal(streetFrom("Jln A"), null);
  assert.equal(streetFrom(null), null);
});

test("tenureKey maps to the transaction words", () => {
  assert.equal(tenureKey("Freehold"), "KEKAL");
  assert.equal(tenureKey("Leasehold"), "PAJAKAN");
  assert.equal(tenureKey(""), null);
});

test("typeRule picks the transaction type and honours corner lots", () => {
  assert.equal(typeRule({ category: "Residential", property_sub_type: "2-storey Terraced House", unit_type: "Intermediate" }).regex, "RUMAH TERES\\s*-\\s*TENGAH");
  assert.equal(typeRule({ category: "Residential", property_sub_type: "1-storey Terraced House", unit_type: "Corner Lot" }).regex, "RUMAH TERES\\s*-\\s*(HUJUNG|TEPI)");
  assert.equal(typeRule({ category: "Residential", property_type: "Semi-Detached House" }).regex, "RUMAH BERKEMBAR");
  assert.equal(typeRule({ category: "Residential", property_sub_type: "Bungalow" }).regex, "RUMAH SESEBUAH");
  assert.equal(typeRule({ category: "Residential", property_type: "Condominium" }).strata, true);
  assert.equal(typeRule({ category: "Commercial", property_sub_type: "Shop" }).regex, "KEDAI|PEJABAT");
  assert.equal(typeRule({ category: "Industrial", property_sub_type: "Semi-D factory" }).regex, "KILANG BERKEMBAR");
  assert.equal(typeRule({ category: "Industrial", property_sub_type: "Detached factory" }).regex, "KILANG SESEBUAH");
  assert.equal(typeRule({ category: "Land" }).regex, null);
});

test("tolerances widen for bigger, less uniform property", () => {
  assert.deepEqual(tolerances("Residential"), { land: 0.15, builtUp: 0.2 });
  assert.deepEqual(tolerances("Industrial"), { land: 0.25, builtUp: 0.25 });
});

test("buildCompare makes the database arguments and a summary", () => {
  const { args, summary } = buildCompare(
    { title: "Taman Ipoh Timur, Ipoh | Freehold", address: "Lebuh Perajurit 3", category: "Residential", property_sub_type: "1-storey Terraced House", unit_type: "Intermediate", built_up: "1100", land_size: "1,400", tenure: "Freehold" },
    "Taman Ipoh Timur",
    ["KEDIAMAN"]
  );
  assert.equal(args.p_township, "Taman Ipoh Timur");
  assert.equal(args.p_storeys, 1);
  assert.equal(args.p_land, 1400);
  assert.equal(args.p_bu, 1100);
  assert.equal(args.p_tenure, "KEKAL");
  assert.equal(args.p_street, " LEBUH PERAJURIT 3 ");
  assert.match(args.p_text, /TAMAN IPOH TIMUR/);
  assert.deepEqual(summary.landRange, [1190, 1610]);
  assert.deepEqual(summary.builtUpRange, [880, 1320]);
  assert.equal(summary.weak, false);
});

test("a listing with no size is flagged weak, and condos ignore land", () => {
  assert.equal(buildCompare({ category: "Residential", property_sub_type: "Bungalow" }, "X", null).summary.weak, true);
  const condo = buildCompare({ category: "Residential", property_type: "Condominium", built_up: "900", land_size: "900" }, "X", null);
  assert.equal(condo.args.p_land, null);
  assert.equal(condo.args.p_bu, 900);
});
