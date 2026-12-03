import test from "node:test";
import assert from "node:assert/strict";
import { areaText, cleanRemarks, detailRows, heightText, powerText, sheetPhotoUrls } from "./clientSheet.ts";

const REMARKS = `INDUSTRIAL PROPERTY FOR SALE – MENGLEMBU, IPOH

Industrial property with existing high-ceiling open shed and cold storage facilities.

PROPERTY DETAILS

* Land Area: 2,054 sqm (Approx. 22,108 sqft)
* Tenure: Leasehold

For more information or to arrange a viewing, please contact:

Max Chea
Gather Properties Sdn Bhd
012-345 6789`;

test("the contact block, company, phone and a repeated title are removed", () => {
  const out = cleanRemarks(REMARKS, { agentName: "Max Chea", title: "Industrial property for sale – Menglembu, Ipoh" });
  assert.ok(!/Gather|Sdn|012|contact|viewing|Max Chea/i.test(out), out);
  assert.ok(!/^INDUSTRIAL PROPERTY FOR SALE/i.test(out), out);
  assert.match(out, /existing high-ceiling open shed/);
  assert.match(out, /• Land Area: 2,054 sqm/);
  assert.match(out, /• Tenure: Leasehold/);
});
test("emails, links and a hanging colon line are removed", () => {
  const out = cleanRemarks("Nice factory.\nmail a@b.com\nsee https://x.y/z\nFor details:", {});
  assert.equal(out, "Nice factory.");
});
test("nothing is lost when there is no contact block", () => {
  assert.equal(cleanRemarks("Corner lot.\n* Freehold", {}), "Corner lot.\n• Freehold");
  assert.equal(cleanRemarks(null), "");
});
test("bare numbers get units", () => {
  assert.equal(areaText("22108"), "22,108 sqft");
  assert.equal(areaText("2,054 sqm"), "2,054 sqm");
  assert.equal(heightText("30"), "30 ft");
  assert.equal(heightText("40 ft"), "40 ft");
  assert.equal(powerText("100"), "100 Amps");
  assert.equal(powerText("60 Amps"), "60 Amps");
});
test("detail rows only list what exists, with units", () => {
  const rows = detailRows({ industrial_property_type: "Factory", industrial_zoning: "Medium Industrial", industrial_ceiling_height: "30", industrial_power_supply: "100", land_size: "22108", built_up: "7000", tenure: "Leasehold", bedrooms: null });
  assert.deepEqual(rows.map((r) => `${r.label}=${r.value}`), ["Type=Factory", "Tenure=Leasehold", "Land size=22,108 sqft", "Built-up=7,000 sqft", "Zoning=Medium Industrial", "Ceiling height=30 ft", "Power supply=100 Amps"]);
});
test("photos: cover first, mid-size copies, as many as asked", () => {
  const base = "https://x.supabase.co/storage/v1/object/public/property-images/5/";
  const photos = [{ photo_type: "Kitchen", image_url: base + "Kitchen.jpg?t=1" }, { photo_type: "Factory Front", image_url: base + "Factory_Front.jpg?t=1" }, { photo_type: "Photo 3", image_url: base + "Photo_3.jpg?t=1" }];
  const urls = sheetPhotoUrls("Industrial", photos, 2);
  assert.equal(urls.length, 2);
  assert.equal(urls[0], base + "medium/Factory_Front.jpg?t=1");
  assert.deepEqual(sheetPhotoUrls("Industrial", photos, 0), []);
});
