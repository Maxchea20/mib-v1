import test from "node:test";
import assert from "node:assert/strict";
import { clipSeconds, estimateUsd, scenePrompt, canMakeScene } from "./sceneVideo.ts";

const scene = { n: 2, seconds: 6, kind: "avatar", photo: 1, avatar: "right", cue: "point to the left", line: "This semi-D has 5 bedrooms.", onScreen: "" };

test("clips are 4, 8 or 12 seconds", () => {
  assert.equal(clipSeconds(2), "4");
  assert.equal(clipSeconds(4), "4");
  assert.equal(clipSeconds(6), "8");
  assert.equal(clipSeconds(8), "8");
  assert.equal(clipSeconds(9), "12");
});

test("the estimate follows the clip length", () => {
  assert.equal(estimateUsd("sora-2", 6), 0.8);
  assert.equal(estimateUsd("sora-2-pro", 6), 2.4);
});

test("the prompt locks the photo and carries the exact line", () => {
  const p = scenePrompt(scene, "Front");
  assert.ok(p.includes("first frame"));
  assert.ok(p.includes("Do not add, remove"));
  assert.ok(p.includes('"This semi-D has 5 bedrooms."'));
  assert.ok(p.includes("on the right of the frame"));
  assert.ok(p.includes("8 seconds"));
});

test("only a non-hook scene with a photo can be made", () => {
  assert.equal(canMakeScene(scene), true);
  assert.equal(canMakeScene({ ...scene, kind: "hook" }), false);
  assert.equal(canMakeScene({ ...scene, photo: null }), false);
});
