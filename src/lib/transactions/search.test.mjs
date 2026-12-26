import test from "node:test";
import assert from "node:assert/strict";
import { cleanText, cleanTownship, parseFilters, toQuery, maskIc, money, plain, PAGE_SIZE } from "./search.ts";

test("cleanText removes characters that mean something inside a filter", () => {
  assert.equal(cleanText("taman,(ipoh)%*\\ jaya"), "taman ipoh jaya");
  assert.equal(cleanText("  a   b "), "a b");
  assert.equal(cleanText("x".repeat(200)).length, 60);
});

test("parseFilters accepts only known values and sane numbers", () => {
  const f = parseFilters({ district: "KINTA", category: "HACK", minPrice: "100,000", maxPrice: "abc", fromYear: "2019", toYear: "3000", sort: "priceHigh", page: "3", withPrice: "1" });
  assert.equal(f.district, "KINTA");
  assert.equal(f.category, "");
  assert.equal(f.minPrice, 100000);
  assert.equal(f.maxPrice, null);
  assert.equal(f.fromYear, 2019);
  assert.equal(f.toYear, null);
  assert.equal(f.sort, "priceHigh");
  assert.equal(f.page, 3);
  assert.equal(f.withPrice, true);
});

test("parseFilters falls back to defaults", () => {
  const f = parseFilters({ sort: "nonsense", page: "-4" });
  assert.equal(f.sort, "newest");
  assert.equal(f.page, 1);
  assert.equal(f.q, "");
  assert.equal(PAGE_SIZE, 50);
});

test("toQuery keeps only what was set and round-trips", () => {
  const f = parseFilters({ q: "ipoh garden", district: "KINTA", minPrice: "200000", page: "2" });
  const qs = toQuery(f, 2);
  const back = parseFilters(Object.fromEntries(new URLSearchParams(qs)));
  assert.deepEqual(back, f);
  assert.equal(toQuery(parseFilters({}), 1), "");
});

test("maskIc hides IC shapes and long digit runs but keeps ordinary names", () => {
  assert.equal(maskIc("TAN AH KOW 880101-08-1234"), "TAN AH KOW [hidden]");
  assert.equal(maskIc("880101081234"), "[hidden]");
  assert.equal(maskIc("ABC SDN BHD"), "ABC SDN BHD");
  assert.equal(maskIc(null), "");
});

test("money and plain read the source placeholders", () => {
  assert.equal(money("1,234,567"), "RM 1,234,567");
  assert.equal(money("0"), "-");
  assert.equal(money(""), "-");
  assert.equal(plain("(0)"), "-");
  assert.equal(plain(" KEKAL "), "KEKAL");
});

test("township keeps brackets and commas but drops wildcards", () => {
  assert.equal(cleanTownship("Bandar Cyber Ipoh (Bandar Siber)"), "Bandar Cyber Ipoh (Bandar Siber)");
  assert.equal(cleanTownship("Chandan Raya, Menglembu"), "Chandan Raya, Menglembu");
  assert.equal(cleanTownship("50%_off\\"), "50 off");
  const f = parseFilters({ township: "Bercham", category: "KEDIAMAN" });
  assert.equal(f.township, "Bercham");
  assert.match(toQuery(f, 1), /township=Bercham/);
});
