import test from "node:test";
import assert from "node:assert/strict";
import { applyFix, beforePath, cleanShape, curve, layoutFor, measure, versionOf } from "./enhancePhoto.ts";

const near43 = (l) => Math.abs(l.width / l.height - 4 / 3) < 0.004;
const fill = (n, ...c) => Uint8Array.from({ length: n * 3 }, (_, i) => c[i % 3]);

test("every 4:3 choice gives a 4:3 picture, never above 1600 x 1200", () => {
  for (const [w, h] of [[2048, 1152], [1600, 900], [590, 332], [1080, 810], [720, 960], [810, 1080], [797, 376], [1600, 1200], [901, 677], [60, 1600]])
    for (const s of ["auto", "crop", "whole"]) {
      const l = layoutFor(w, h, s);
      assert.ok(near43(l), `${w}x${h} ${s} ${l.width}x${l.height}`);
      assert.ok(l.width <= 1600 && l.height <= 1200);
      assert.ok(l.cut.left >= 0 && l.cut.top >= 0 && l.cut.left + l.cut.width <= w && l.cut.top + l.cut.height <= h);
      assert.ok(l.inner.left >= 0 && l.inner.top >= 0 && l.inner.left + l.inner.width <= l.width && l.inner.top + l.inner.height <= l.height);
    }
});

test("a normal wide photo is cut, a tall or very wide one is kept whole", () => {
  assert.equal(layoutFor(1600, 900, "auto").mode, "crop");
  assert.equal(layoutFor(1200, 900, "auto").mode, "crop");
  assert.equal(layoutFor(720, 960, "auto").mode, "whole");
  assert.equal(layoutFor(797, 376, "auto").mode, "whole");
  const tall = layoutFor(720, 960, "auto");
  assert.deepEqual(tall.cut, { left: 0, top: 0, width: 720, height: 960 });
  assert.ok(Math.abs(tall.inner.width / tall.inner.height - 0.75) < 0.005);
});

test("a small photo is not blown up too much, and 'keep' keeps the shape", () => {
  assert.ok(layoutFor(590, 443, "crop").width <= 590 * 1.6 + 4);
  const k = layoutFor(1600, 900, "keep");
  assert.deepEqual([k.width, k.height], [1600, 900]);
  assert.equal(layoutFor(500, 1000, "keep").height, 1600);
});

test("a green lean on white walls is reduced", () => {
  const px = fill(1000, 170, 190, 168);
  const fix = measure(px);
  assert.ok(fix.gains[1] < 1 && fix.gains[0] > 1 && fix.gains[2] > 1);
  applyFix(px, fix);
  assert.ok(px[1] - px[0] < 12, `${px[0]},${px[1]},${px[2]}`);
});

test("grass or a coloured wall is not turned grey", () => {
  assert.deepEqual(measure(fill(1000, 60, 140, 40)).gains, [1, 1, 1]);
  assert.deepEqual(measure(fill(1000, 200, 60, 40)).gains, [1, 1, 1]);
});

test("a dark photo is lifted, a bright one is never darkened", () => {
  // a dim room: tones from 5 to 104, the middle one about 55
  const dark = Uint8Array.from({ length: 3000 }, (_, i) => 5 + (Math.floor(i / 3) % 100));
  const middle = 50 * 3;
  applyFix(dark, measure(dark.slice()));
  assert.ok(dark[middle] > 55 * 1.3, String(dark[middle]));
  assert.equal(measure(fill(1000, 210, 210, 210)).gamma, 1);
  const bright = fill(1000, 210, 210, 210);
  applyFix(bright, measure(bright.slice()));
  assert.ok(bright[0] >= 209);
});

test("the curve always rises", () => {
  for (const fix of [measure(fill(500, 40, 60, 45)), measure(fill(500, 180, 200, 170)), measure(new Uint8Array(0))])
    for (const c of [0, 1, 2]) {
      const t = curve(fix, c);
      for (let v = 1; v < 256; v++) assert.ok(t[v] >= t[v - 1]);
    }
});

test("the kept photo belongs to one version only", () => {
  assert.equal(versionOf("?t=1798619227505"), "1798619227505");
  assert.equal(versionOf(""), null);
  assert.equal(versionOf(null), null);
  assert.equal(beforePath(12, "Front_House", "99"), "12/before-enhance/Front_House-99.jpg");
  assert.equal(cleanShape("nonsense"), "auto");
  assert.equal(cleanShape("whole"), "whole");
});
