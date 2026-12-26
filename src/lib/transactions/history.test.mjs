import test from "node:test";
import assert from "node:assert/strict";
import { categoriesFor, likeEscape, rm, askingVsTypical, isSale } from "./history.ts";

test("categoriesFor maps listing categories to transaction categories", () => {
  assert.deepEqual(categoriesFor("Residential"), ["KEDIAMAN"]);
  assert.deepEqual(categoriesFor(" industrial "), ["INDUSTRI", "PERINDUSTRIAN"]);
  assert.deepEqual(categoriesFor("Land"), ["PERTANIAN", "PEMBANGUNAN"]);
  assert.equal(categoriesFor("Other"), null);
  assert.equal(categoriesFor(null), null);
});

test("likeEscape makes wildcards literal", () => {
  assert.equal(likeEscape("100%_a\\b"), "100\\%\\_a\\\\b");
  assert.equal(likeEscape("Bandar Cyber Ipoh (Bandar Siber)"), "Bandar Cyber Ipoh (Bandar Siber)");
});

test("rm formats money and hides empty values", () => {
  assert.equal(rm(275000), "RM 275,000");
  assert.equal(rm("145000"), "RM 145,000");
  assert.equal(rm(0), "-");
  assert.equal(rm(null), "-");
});

test("askingVsTypical words the gap", () => {
  assert.equal(askingVsTypical(310000, 275000), "13% above");
  assert.equal(askingVsTypical(250000, 275000), "9% below");
  assert.equal(askingVsTypical(278000, 275000), "about the same as");
  assert.equal(askingVsTypical(null, 275000), null);
  assert.equal(askingVsTypical(100, 0), null);
});

test("isSale only for sale listings", () => {
  assert.equal(isSale("For Sale"), true);
  assert.equal(isSale("Sale"), true);
  assert.equal(isSale("For Rent"), false);
  assert.equal(isSale(null), false);
});
