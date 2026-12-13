import test from "node:test";
import assert from "node:assert/strict";
import { slimRecord, chunkRows, KEEP } from "./extract-ipoh-transactions.mjs";

const row = (o = {}) => ({
  source: "Ipoh", Date: "2018-05-02", "Transacted_Price_(RM)": "245,000", "Land_Area_(sf)": "1,540.5", Address: " 12 JALAN X ",
  SCHEME: "TMN Y", Vendor: "SOME NAME SDN BHD", Purchaser: "A PERSON", Share: "1/1", Ref: "B/1", Title_No: "9", Bedroom: "3", ID: "77", ...o,
});

test("keeps only Ipoh rows and drops every name and reference", () => {
  const s = slimRecord(row());
  assert.equal(s.SCHEME, "TMN Y");
  assert.equal(s.Address, "12 JALAN X");
  assert.equal(s["Transacted_Price_(RM)"], 245000);
  assert.equal(s["Land_Area_(sf)"], 1540.5);
  assert.equal(s.Bedroom, 3);
  for (const bad of ["Vendor", "Purchaser", "Share", "Ref", "Title_No", "Lot_No"]) assert.equal(bad in s, false);
  assert.deepEqual(Object.keys(s), KEEP);
  assert.equal(slimRecord(row({ source: "Klang Valley" })), null);
  assert.equal(slimRecord(null), null);
});

test("blanks become null and bad numbers do not become NaN", () => {
  const s = slimRecord(row({ "Transacted_Price_(RM)": "n/a", Address: "", SCHEME: null }));
  assert.equal(s["Transacted_Price_(RM)"], null);
  assert.equal(s.Address, null);
  assert.equal(s.SCHEME, null);
});

test("chunks stay under the size limit and keep every row in order", () => {
  const rows = Array.from({ length: 50 }, (_, i) => slimRecord(row({ ID: String(i) })));
  const chunks = chunkRows(rows, 2000);
  assert.ok(chunks.length > 1);
  assert.equal(chunks.flat().length, 50);
  assert.equal(chunks.flat()[49].ID, "49");
  for (const c of chunks) assert.ok(Buffer.byteLength(JSON.stringify(c)) <= 2000 + 400);
});
