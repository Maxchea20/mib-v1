import test from "node:test";
import assert from "node:assert/strict";
import { beforePath, emptyShare, ENHANCE_PROMPT, fewAtATime, MAX_EMPTY, OUT_HEIGHT, OUT_WIDTH, versionOf } from "./enhancePhoto.ts";

test("the picture is a true 4:3 in a size the image model takes", () => {
  assert.equal(OUT_WIDTH / OUT_HEIGHT, 4 / 3);
  assert.ok(OUT_WIDTH % 16 === 0 && OUT_HEIGHT % 16 === 0);
});

test("the instruction asks for a full 4:3, colour and quality, and forbids inventing things", () => {
  for (const words of ["fills the whole canvas", "white balance", "sharp clean detail", "Do not add, remove", "do not hide damage", "No magenta, blur"]) assert.ok(ENHANCE_PROMPT.includes(words), words);
});

test("a picture with an unfilled band is noticed, pink walls and flowers are not", () => {
  const px = (n, ...c) => Array.from({ length: n * 3 }, (_, i) => c[i % 3]);
  assert.ok(emptyShare(Uint8Array.from([...px(95, 200, 200, 200), ...px(5, 255, 0, 255)])) > MAX_EMPTY);
  assert.equal(emptyShare(Uint8Array.from(px(100, 240, 150, 200))), 0);
  assert.equal(emptyShare(new Uint8Array(0)), 0);
});

test("a few photos at a time, every photo once", async () => {
  let now = 0, most = 0;
  const done = [];
  await fewAtATime([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
    most = Math.max(most, ++now);
    await new Promise((r) => setTimeout(r, 5));
    now--;
    done.push(n);
  });
  assert.equal(most, 3);
  assert.deepEqual(done.sort(), [1, 2, 3, 4, 5, 6, 7]);
  await fewAtATime([], 3, async () => assert.fail());
});

test("the kept photo belongs to one version only", () => {
  assert.equal(versionOf("?t=1798619227505"), "1798619227505");
  assert.equal(versionOf(""), null);
  assert.equal(versionOf(null), null);
  assert.equal(beforePath(12, "Front_House", "99"), "12/before-enhance/Front_House-99.jpg");
});
