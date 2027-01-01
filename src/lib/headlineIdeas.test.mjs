import test from "node:test";
import assert from "node:assert/strict";
import { formatHeadline, headlineFacts, readHeadlines, tenureConflict } from "./headlineIdeas.ts";

const facts = { title: "Lahat, Ipoh | Factory", land_size: "1.5 acres", highlights: ["Ceiling height 40ft", "600amp", "3,972 sqft"] };
const read = (headlines, f = facts, seen = []) => readHeadlines(JSON.stringify({ headlines }), f, seen);

test("only words, numbers and commas, every word with a capital", () => {
  assert.equal(formatHeadline("fully covered factory | 40ft ceiling & 600amp power!"), "Fully Covered Factory, 40ft Ceiling And 600amp Power");
  assert.equal(formatHeadline("semi-detached house – gated,guarded / “new”."), "Semi Detached House, Gated, Guarded New");
  assert.equal(formatHeadline("3,972 sqft corner lot,5 bedrooms,, owner's unit,"), "3,972 Sqft Corner Lot, 5 Bedrooms, Owners Unit");
  assert.match(formatHeadline("a+b (c) #1 *x* 3,972"), /^[\p{L}\p{N} ,]+$/u);
});

test("numbers the listing does not have, decimals, prices and phone numbers are dropped", () => {
  assert.deepEqual(read(["40ft ceiling, 600amp", "50ft ceiling", "1.5 acres, factory", "Rent RM600", "Call 0165210993", "3,972 sqft factory"]), ["40ft Ceiling, 600amp", "3,972 Sqft Factory"]);
});

test("too long, repeated, already shown and the listing's own name are dropped; three are shown", () => {
  assert.deepEqual(read(["x".repeat(71), "Same One", "same, one", "Old One", "lahat ipoh factory"], facts, ["Old, One"]), ["Same One"]);
  assert.equal(read(["a", "b", "c", "d"]).length, 3);
  assert.deepEqual(readHeadlines("{", facts), []);
});

test("tenure is left out when the listing disagrees with itself", () => {
  const mixed = { title: "Freehold Semi-D", tenure: "Leasehold" };
  assert.equal(tenureConflict(mixed), true);
  assert.deepEqual(read(["Freehold, Gated", "Leasehold Home", "Gated And Guarded"], mixed), ["Gated And Guarded"]);
  assert.deepEqual(read(["Freehold, Gated"], { title: "A", tenure: "Freehold" }), ["Freehold, Gated"]);
});

test("only known listing facts are sent to the AI", () => {
  assert.deepEqual(headlineFacts({ title: " A ", price: 5, owner: "x", address: "y", bedrooms: 4, highlights: ["", "New", 7], area: "" }), { title: "A", bedrooms: 4, highlights: ["New"] });
  assert.deepEqual(headlineFacts(null), {});
});
