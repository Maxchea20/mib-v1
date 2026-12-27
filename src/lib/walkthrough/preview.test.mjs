import test from "node:test";
import assert from "node:assert/strict";
import { previewPath, coverScale, frameCss, previewSeconds } from "./preview.ts";
import { MOVE_IDS } from "./models.ts";

test("every move and strength has a path that never shows the photo's edges", () => {
  for (const m of MOVE_IDS) for (const s of ["subtle", "normal", "strong"]) {
    const p = previewPath(m, s);
    for (const fr of [p.from, ...(p.via ? [p.via] : []), p.to]) assert.ok(fr.scale >= coverScale(fr.x, fr.y, fr.rotate) - 1e-9, `${m} ${s}`);
  }
});

test("directions match the move", () => {
  const right = previewPath("pan-right", "normal");
  assert.ok(right.from.x > right.to.x, "pan right slides the picture left");
  const zin = previewPath("zoom-in", "normal"), zout = previewPath("zoom-out", "normal");
  assert.ok(zin.to.scale > zin.from.scale);
  assert.ok(zout.to.scale < zout.from.scale);
  const up = previewPath("tilt-up", "normal");
  assert.ok(up.from.y < up.to.y, "tilt up slides the picture down");
});

test("stronger moves travel further", () => {
  const d = (s) => { const p = previewPath("pan-left", s); return Math.abs(p.to.x - p.from.x); };
  assert.ok(d("subtle") < d("normal") && d("normal") < d("strong"));
  const z = (s) => { const p = previewPath("zoom-in", s); return p.to.scale - p.from.scale; };
  assert.ok(z("subtle") < z("normal") && z("normal") < z("strong"));
});

test("still barely moves; glide past slides sideways while it closes in", () => {
  const st = previewPath("still", "strong");
  assert.ok(st.to.scale - st.from.scale <= 0.03);
  const g = previewPath("glide-past", "normal");
  assert.ok(g.from.x > g.to.x && g.to.scale > g.from.scale);
});

test("css and timing", () => {
  assert.equal(frameCss({ scale: 1.2, x: 3, y: -2, rotate: 0, blur: 0 }).transform, "translate(3%, -2%) rotate(0deg) scale(1.2)");
  assert.equal(frameCss({ scale: 1, x: 0, y: 0, rotate: 0, blur: 2 }).filter, "blur(2px)");
  assert.equal(previewSeconds(5, previewPath("pan-left", "normal")), 5);
  assert.equal(previewSeconds(5, previewPath("whip-pan", "normal")), 2.5);
  assert.equal(previewSeconds(2, previewPath("whip-pan", "normal")), 1.2);
});

test("round-trip moves end where they started and turn around in the middle", () => {
  for (const m of ["zoom-in-out", "sweep-right", "sweep-left"]) for (const st of ["subtle", "normal", "strong"]) {
    const p = previewPath(m, st);
    assert.ok(p.via, m);
    assert.deepEqual(p.from, p.to, m);
    assert.notDeepEqual(p.from, p.via, m);
  }
  const r = previewPath("sweep-right", "normal"), l = previewPath("sweep-left", "normal");
  assert.ok(r.via.x > r.from.x, "left to right: the picture slides left, then back");
  assert.ok(l.via.x < l.from.x);
  const z = previewPath("zoom-in-out", "normal");
  assert.ok(z.via.scale > z.from.scale);
  assert.equal(previewPath("pan-left", "normal").via, undefined);
});
