import test from "node:test";
import assert from "node:assert/strict";
import { normalizeName, nameScore, groupOfDeal, storeyOfDeal, groupOfListing, storeyOfListing } from "./kintaMatch.ts";
import { findSchemes, searchSchemes, assess, shareBelow, ownerNote } from "./kintaPrices.ts";

test("names are tidied the same way", () => {
  assert.equal(normalizeName("TMN Meru 2 - Scientex"), "TAMAN MERU 2 SCIENTEX");
  assert.equal(normalizeName("Bandar Seri Botani"), normalizeName("BANDAR SRI BOTANI"));
  assert.equal(normalizeName("Sg. Raya"), "SUNGAI RAYA");
});

test("name score: same place high, different place zero", () => {
  assert.equal(nameScore("Taman Cempaka", "TMN CEMPAKA"), 1);
  assert.ok(nameScore("Seri Botani", "Bandar Sri Botani") >= 0.9);
  assert.equal(nameScore("Taman Cempaka", "Taman Pakatan"), 0);
  assert.ok(nameScore("Klebang", "Bandar Baru Sri Klebang") < 0.9);
});

test("deal groups from the data's type text", () => {
  assert.equal(groupOfDeal("KEDIAMAN", "(2) RUMAH TERES - TENGAH"), "Terrace");
  assert.equal(groupOfDeal("KEDIAMAN", "(1) RUMAH TERES KOS RENDAH - TENGAH"), "Low-cost terrace");
  assert.equal(groupOfDeal("KEDIAMAN", "(2) RUMAH BERKEMBAR"), "Semi-D");
  assert.equal(groupOfDeal("KEDIAMAN", "PLOT TERES"), null);
  assert.equal(groupOfDeal("PERDAGANGAN", "(2) KEDAI/PEJABAT-TENGAH"), "Shop / office");
  assert.equal(groupOfDeal("INDUSTRI", "(1.5) KILANG BERKEMBAR"), "Semi-D factory");
  assert.equal(groupOfDeal("INDUSTRI", "PLOT SESEBUAH"), "Industrial land");
  assert.equal(storeyOfDeal("(2) RUMAH TERES - TENGAH"), "2");
  assert.equal(storeyOfDeal("(1.5) KILANG BERKEMBAR"), "1.5");
  assert.equal(storeyOfDeal("RUMAH TERES"), null);
});

test("listing groups and storeys", () => {
  assert.equal(groupOfListing({ category: "Residential", property_sub_type: "Double Storey Terrace" }), "Terrace");
  assert.equal(storeyOfListing({ property_sub_type: "Double Storey Terrace" }), "2");
  assert.equal(storeyOfListing({ property_sub_type: "Single Storey Terrace" }), "1");
  assert.equal(groupOfListing({ category: "Residential", property_sub_type: "Condominium" }), "Condo / flat");
  assert.equal(groupOfListing({ category: "Industrial", property_sub_type: "Semi-D Factory" }), "Semi-D factory");
  assert.equal(groupOfListing({ category: "Land", property_sub_type: "Agricultural" }), null);
});

const stats = (n, p, psf = null) => ({ n, p, psf, size: 1500, years: {}, last: "2024-03-01" });
const data = { built: "x", from: "2019-01-01", to: "2024-03-19", rowsUsed: 1, schemes: {
  "TAMAN CEMPAKA": { name: "Taman Cempaka", area: "Hulu Kinta", n: 300, groups: {} },
  "TAMAN PAKATAN": { name: "Taman Pakatan", area: "Hulu Kinta", n: 200, groups: {} },
  "BANDAR BARU SRI KLEBANG": { name: "Bandar Baru Sri Klebang", area: "Hulu Kinta", n: 900, groups: {} },
  "TAMAN KLEBANG PUTRA": { name: "Taman Klebang Putra", area: "Hulu Kinta", n: 500, groups: {} },
} };

test("findSchemes is sure for a clear match and unsure for a vague one", () => {
  const a = findSchemes(data, ["Taman Cempaka"]);
  assert.equal(a.sure, true);
  assert.equal(a.hits[0].key, "TAMAN CEMPAKA");
  const b = findSchemes(data, ["Klebang"]);
  assert.equal(b.sure, false);
  assert.ok(b.hits.length >= 2);
  assert.equal(findSchemes(data, ["Nowhere Land"]).hits.length, 0);
});

test("searchSchemes needs every word", () => {
  assert.deepEqual(searchSchemes(data, "klebang putra").map((h) => h.key), ["TAMAN KLEBANG PUTRA"]);
  assert.equal(searchSchemes(data, "").length, 0);
});

test("shareBelow reads the percentiles", () => {
  const p = [100, 200, 300, 400, 500];
  assert.equal(shareBelow(p, 300), 50);
  assert.equal(shareBelow(p, 350), 63);
  assert.equal(shareBelow(p, 50), 10);
  assert.equal(shareBelow(p, 900), 90);
});

test("assess levels", () => {
  const s = stats(80, [150000, 200000, 250000, 300000, 350000], { n: 70, med: 160, p25: 140, p75: 180 });
  assert.equal(assess(s, "Terrace", 180000, null).level, "below");
  assert.equal(assess(s, "Terrace", 250000, null).level, "typical");
  assert.equal(assess(s, "Terrace", 320000, null).level, "above");
  assert.equal(assess(s, "Terrace", 400000, null).level, "well-above");
  assert.equal(assess(stats(4, [150000, 200000, 250000, 300000, 350000]), "Terrace", 250000, null).level, "few");
  const a = assess(s, "Terrace", 320000, 1600);
  assert.equal(a.askingPsf, 200);
  assert.equal(a.vsPsfPct, 25);
  assert.equal(a.vsMedianPct, 28);
  assert.equal(a.psfLabel, "per sq ft of land");
  assert.equal(assess(s, "Condo / flat", 320000, 1000).psfLabel, "per sq ft built-up");
});

test("owner note has the facts and no names", () => {
  const s = stats(80, [150000, 200000, 250000, 300000, 350000]);
  const a = assess(s, "Terrace", 320000, null);
  const t = ownerNote({ place: "Taman Cempaka", group: "Terrace", stats: s, a, asking: 320000, from: "2019-01-01", to: "2024-03-19" });
  assert.ok(t.includes("80 registered sales"));
  assert.ok(t.includes("RM 320,000"));
  assert.ok(t.includes("28% above"));
  assert.ok(t.includes("Mar 2024"));
});
