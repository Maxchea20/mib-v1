import test from "node:test";
import assert from "node:assert/strict";
import { CATEGORY_SEO, listingSeoDescription, listingSeoTitle, withBrand } from "./listingSeo.ts";

const L = (o = {}) => ({
  id: 178, title: "Lapangan Perdana, Ipoh | Freehold Corner Semi-Detached House", headline: null, category: "Residential", purpose: "For Sale",
  price: 800000, status: "Available", area: "Panorama Lapangan Perdana", city: "Ipoh", state: "Perak", property_type: "Semi-Detached House",
  property_sub_type: "Semi-Detached House", unit_type: "Corner Lot", bedrooms: 5, bathrooms: 5, built_up: "3972", land_size: "3972",
  tenure: "Freehold", land_type: null, description: null, highlights: null, ...o,
});
const en = (o) => listingSeoTitle(L(o), "en");

test("what it is, for sale, in where", () => {
  assert.equal(en(), "Freehold Corner Semi-Detached House for Sale in Lapangan Perdana, Ipoh");
  assert.equal(en({ title: "Villa D'Polo Semi Detached @ Tiger Lane, Ipoh" }), "Villa D'Polo Semi Detached for Sale in Tiger Lane, Ipoh");
  assert.equal(en({ title: "TAMAN GOLF, IPOH | LUXURY 3-STOREY SEMI-D WITH PRIVATE LIFT" }), "Luxury 3-Storey Semi-D with Private Lift for Sale in Taman Golf, Ipoh");
  assert.equal(en({ title: "INDUSTRIAL PROPERTY FOR SALE – MENGLEMBU, IPOH" }), "Industrial Property for Sale in Menglembu, Ipoh");
});

test("the place is written once, with the state when Ipoh is not named", () => {
  assert.equal(en({ title: "Warehouse for rent, Bercham, Ipoh", purpose: "For Rent" }), "Warehouse for Rent in Bercham, Ipoh");
  assert.equal(en({ title: "MERU PERDANA | FREEHOLD CORNER SHOP", city: null }), "Freehold Corner Shop for Sale in Meru Perdana, Perak");
});

test("sale or rent is not said twice", () => {
  assert.equal(en({ title: "GOPENG | DETACHED FACTORY FOR SALE / RENT", city: null }), "Detached Factory for Sale / Rent in Gopeng, Perak");
  assert.equal(en({ title: "Menglembu i-Park Semi-D Factory For Rent | Built-In Cold Room", purpose: "For Rent" }), "Menglembu i-Park Semi-D Factory for Rent | Built-In Cold Room");
});

test("a title that is only a place gets the kind of property", () => {
  assert.equal(en({ title: "Buntong", category: "Land", area: "Buntong", property_type: null, property_sub_type: null }), "Land for Sale in Buntong, Ipoh");
});

test("Malay and Chinese titles are never the English one", () => {
  assert.equal(listingSeoTitle(L(), "ms"), "Rumah berkembar untuk dijual di Panorama Lapangan Perdana, Ipoh | RM 800,000");
  assert.equal(listingSeoTitle(L({ area: "Taman Canning" }), "ms"), "Rumah berkembar untuk dijual di Taman Canning, Ipoh | RM 800,000");
  assert.equal(listingSeoTitle(L(), "zh"), "怡保 Panorama Lapangan Perdana 半独立式住宅出售 | RM 800,000");
});

test("the description has the facts and how to ask", () => {
  assert.equal(
    listingSeoDescription(L({ title: "Semi-D @ Tiger Lane, Ipoh" }), "en"),
    "Semi-Detached House for sale in Tiger Lane, Ipoh, RM 800,000. 5 bedrooms, 5 bathrooms, land 3,972 sqft. See photos and WhatsApp Max (REN 31953) to view."
  );
  assert.match(listingSeoDescription(L(), "ms"), /RM 800,000.*WhatsApp Max/);
  assert.match(listingSeoDescription(L(), "zh"), /5房.*WhatsApp/);
});

test("doubtful facts are left out", () => {
  const clash = listingSeoDescription(L({ title: "Pengkalan 2, Ipoh | Freehold Warehouse", tenure: "Leasehold", bedrooms: 0, bathrooms: null }), "en");
  assert.doesNotMatch(clash, /leasehold|freehold|bedroom/i);
  assert.doesNotMatch(listingSeoDescription(L({ land_size: "25.5", built_up: "0" }), "en"), /25\.5|built-up/);
});

test("an almost empty listing still makes sense", () => {
  const bare = L({ title: null, price: null, area: null, city: null, state: null, property_type: null, property_sub_type: null, bedrooms: null, bathrooms: null, built_up: null, land_size: null, tenure: null });
  for (const lang of ["en", "ms", "zh"]) {
    for (const text of [listingSeoTitle(bare, lang), listingSeoDescription(bare, lang)]) assert.doesNotMatch(text, /null|undefined|NaN|\bin [.,]|di [.,]/);
  }
});

test("the business name is added only when it fits", () => {
  assert.equal(withBrand("Land for Sale in Buntong, Ipoh"), "Land for Sale in Buntong, Ipoh | Max Property");
  assert.equal(withBrand("x".repeat(50)), "x".repeat(50));
});

test("category pages have their own title and description in each language", () => {
  const all = Object.values(CATEGORY_SEO).flatMap((c) => Object.values(c));
  assert.equal(new Set(all.map((s) => s.title)).size, 12);
  for (const s of all) assert.ok(s.title.length <= 60 && s.description.length <= 175 && /WhatsApp/.test(s.description));
});
