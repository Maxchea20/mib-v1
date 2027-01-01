import test from "node:test";
import assert from "node:assert/strict";
import { hookInstructions, readHooks } from "./hookIdeas.ts";

const listing = { title: "Lapangan Perdana, Ipoh", price: 800000, bedrooms: 5, land_size: "3972", description: "Asking RM800,000. 3-storey, 3,972 sqft." };
const read = (hooks, showPrice = true, seen = [], lang = "en") => readHooks(JSON.stringify({ hooks }), lang, listing, showPrice, seen);

test("hooks with a number the listing does not have are dropped", () => {
  assert.deepEqual(read(["5 bedrooms. Who gets the top floor?", "Only 6 bedrooms?", "RM800,000 in Ipoh. Worth it?", "RM80,000 in Ipoh?", "What does 3,972 sqft look like?"]), [
    "5 bedrooms. Who gets the top floor?", "RM800,000 in Ipoh. Worth it?", "What does 3,972 sqft look like?",
  ]);
});

test("the price never appears when the owner hides it", () => {
  assert.deepEqual(read(["RM800,000 in Ipoh?", "RM 800000?", "Still sharing a bathroom?"], false), ["Still sharing a bathroom?"]);
  assert.ok(hookInstructions("en", false).includes("Never mention it"));
});

test("repeats, hooks already shown and over-long hooks are dropped, and at most 5 are kept", () => {
  assert.deepEqual(read(["Same one?", "same one", "Old one", "x".repeat(61), 7, ""], true, ["Old one!"]), ["Same one?"]);
  assert.deepEqual(read(["好".repeat(31), "还在跟家人抢浴室？"], true, [], "zh"), ["还在跟家人抢浴室？"]);
  assert.equal(read(["a", "b", "c", "d", "e", "f"]).length, 5);
});

test("a broken answer gives no ideas", () => {
  assert.deepEqual(readHooks("{", "en", listing, true), []);
  assert.deepEqual(readHooks("null", "en", listing, true), []);
});
