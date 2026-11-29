import test from "node:test";
import assert from "node:assert/strict";
import { isImportedType, importedPhotos, filesFor } from "./importedPhotos.ts";

const U = (n) => `https://a.supabase.co/storage/v1/object/public/property-images/77/Photo_${n}.jpg?t=1`;

test("only Photo N types are imported photos", () => {
  assert.equal(isImportedType("Photo 1"), true);
  assert.equal(isImportedType("Photo 12"), true);
  assert.equal(isImportedType("Front House"), false);
  assert.equal(isImportedType("Photo"), false);
  assert.equal(isImportedType(null), false);
});

test("imported photos come out in numeric order and rooms are left alone", () => {
  const rows = [
    { id: 1, photo_type: "Photo 10", image_url: U(10) },
    { id: 2, photo_type: "Kitchen", image_url: "k" },
    { id: 3, photo_type: "Photo 2", image_url: U(2) },
    { id: 4, photo_type: "Photo 3", image_url: null },
  ];
  assert.deepEqual(importedPhotos(rows).map((r) => r.id), [3, 1]);
});

test("deleting a photo removes its main, mid-size and small files", () => {
  assert.deepEqual(filesFor(U(2)), { bucket: "property-images", paths: ["77/Photo_2.jpg", "77/medium/Photo_2.jpg", "77/thumb/Photo_2.jpg"] });
  assert.equal(filesFor("https://elsewhere.com/x.jpg"), null);
});

import { slotsFor, slotPaths, movePlan } from "./photoSlots.ts";

test("slots follow the listing's category", () => {
  assert.equal(slotsFor("Industrial")[0], "Factory Front");
  assert.ok(slotsFor("Commercial").includes("Shop Front"));
  assert.deepEqual(slotsFor("Other"), []);
  assert.deepEqual(slotPaths(77, "Main Gate"), { file: "Main_Gate.jpg", main: "77/Main_Gate.jpg", medium: "77/medium/Main_Gate.jpg", thumb: "77/thumb/Main_Gate.jpg" });
});

test("moving an imported photo into a slot copies its three files, and refuses anything else", () => {
  const from = filesFor("https://a.supabase.co/storage/v1/object/public/property-images/77/Photo_3.jpg?t=1");
  const plan = movePlan({ propertyId: 77, slot: "Warehouse", slots: slotsFor("Industrial"), from });
  assert.deepEqual(plan.copies, [
    { from: "77/Photo_3.jpg", to: "77/Warehouse.jpg" },
    { from: "77/medium/Photo_3.jpg", to: "77/medium/Warehouse.jpg" },
    { from: "77/thumb/Photo_3.jpg", to: "77/thumb/Warehouse.jpg" },
  ]);
  assert.equal(plan.file, "Warehouse.jpg");
  assert.equal(movePlan({ propertyId: 77, slot: "Kitchen", slots: slotsFor("Industrial"), from }), null); // not a slot of this listing
  assert.equal(movePlan({ propertyId: 77, slot: "Warehouse", slots: slotsFor("Industrial"), from: null }), null);
});

import { checkMoves } from "./photoSlots.ts";

test("several photos can be moved in one go, each to its own slot", () => {
  const slots = slotsFor("Industrial");
  assert.deepEqual(checkMoves([{ id: 1, slot: "Warehouse" }, { id: 2, slot: "Office" }], slots), { ok: true });
  assert.equal(checkMoves([], slots).ok, false);
  assert.match(checkMoves([{ id: 1, slot: "Warehouse" }, { id: 2, slot: "Warehouse" }], slots).error, /Two photos are set to Warehouse/);
  assert.match(checkMoves([{ id: 1, slot: "Kitchen" }], slots).error, /not a photo slot/);
});
