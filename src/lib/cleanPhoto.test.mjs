import test from "node:test";
import assert from "node:assert/strict";
import { cleanRect, padRect, editSize, toPixels, featherAlpha, originalPath, MIN_BOX } from "./cleanPhoto.ts";

test("the box from the browser is made safe", () => {
  assert.deepEqual(cleanRect({ x: 0.2, y: 0.3, w: 0.4, h: 0.1 }), { x: 0.2, y: 0.3, w: 0.4, h: 0.1 });
  assert.deepEqual(cleanRect({ x: -1, y: 0.5, w: 5, h: 0.2 }), { x: 0, y: 0.5, w: 1, h: 0.2 }); // kept inside the photo
  const corner = cleanRect({ x: 0.9, y: 0.9, w: 0.5, h: 0.5 });
  assert.ok(Math.abs(corner.w - 0.1) < 1e-9 && Math.abs(corner.h - 0.1) < 1e-9);
  for (const bad of [null, undefined, "x", {}, { x: "1", y: 0, w: 1, h: 1 }, { x: NaN, y: 0, w: 1, h: 1 }, { x: 0.1, y: 0.1, w: MIN_BOX / 2, h: 0.5 }, { x: 1, y: 0, w: 0.5, h: 0.5 }])
    assert.equal(cleanRect(bad), null, JSON.stringify(bad));
});

test("the filled area is a little wider than the box, and stays inside the photo", () => {
  const p = padRect({ x: 0.3, y: 0.4, w: 0.2, h: 0.1 }, 0.02);
  assert.ok(p.x < 0.3 && p.y < 0.4 && p.w > 0.2 && p.h > 0.1);
  const edge = padRect({ x: 0, y: 0.95, w: 1, h: 0.05 }, 0.02);
  assert.equal(edge.x, 0);
  assert.ok(edge.x + edge.w <= 1 && edge.y + edge.h <= 1);
});

test("OpenAI's picture size follows the photo's shape", () => {
  assert.equal(editSize(1600, 1200).size, "1536x1024");
  assert.equal(editSize(1200, 1600).size, "1024x1536");
  assert.equal(editSize(1000, 1000).size, "1024x1024");
  assert.equal(editSize(1000, 900).size, "1024x1024");
});

test("the box in pixels stays inside the picture", () => {
  assert.deepEqual(toPixels({ x: 0.5, y: 0.5, w: 0.25, h: 0.25 }, 1000, 800), { left: 500, top: 400, width: 250, height: 200 });
  const e = toPixels({ x: 0.9, y: 0.9, w: 0.1, h: 0.1 }, 1000, 800);
  assert.ok(e.left + e.width <= 1000 && e.top + e.height <= 800 && e.width >= 1 && e.height >= 1);
});

test("the patch fades at its edge so there is no visible line", () => {
  const a = featherAlpha(40, 30, 8);
  assert.equal(a.length, 1200);
  assert.ok(a[0] < 60, "corner is mostly the original");
  assert.equal(a[15 * 40 + 20], 255, "centre is all patch");
  assert.ok(a[15 * 40 + 3] > a[15 * 40 + 0] && a[15 * 40 + 3] < 255, "fades in");
});

test("the original is kept in its own folder", () => {
  assert.equal(originalPath(77, "Warehouse.jpg"), "77/original/Warehouse.jpg");
});
