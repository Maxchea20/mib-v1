import test from "node:test";
import assert from "node:assert/strict";
import { planScene, scenePrompt, canMakeScene, framePrompt, needsOnSiteFrame } from "./sceneVideo.ts";

const scene = { n: 2, seconds: 6, kind: "avatar", photo: 1, avatar: "right", cue: "point to the left", line: "This semi-D has 5 bedrooms.", onScreen: "" };

test("a scene with a spoken line uses the voice model and 4, 6 or 8 seconds", () => {
  assert.deepEqual(planScene({ ...scene, seconds: 3 }).duration, 4);
  assert.deepEqual(planScene(scene).duration, 6);
  assert.deepEqual(planScene({ ...scene, seconds: 7 }).duration, 8);
  const p = planScene(scene);
  assert.equal(p.model, "veo3.1_fast");
  assert.equal(p.audio, true);
  assert.equal(p.credits, 90);
});

test("a photo-only scene uses the motion model and 5 or 10 seconds", () => {
  const p = planScene({ ...scene, kind: "photo", avatar: "none", line: "", seconds: 3 });
  assert.equal(p.model, "gen4_turbo");
  assert.equal(p.duration, 5);
  assert.equal(p.credits, 25);
});

test("the prompt locks the photo, carries the exact line and fits Runway's limit", () => {
  const p = scenePrompt(scene, "Front");
  assert.ok(p.includes("first frame"));
  assert.ok(p.includes("Do not add, remove"));
  assert.ok(p.includes('"This semi-D has 5 bedrooms."'));
  assert.ok(p.includes("on the right of the frame"));
  assert.ok(p.includes("6 seconds"));
  assert.ok(p.length <= 1000);
});

test("only a non-hook scene with a photo can be made", () => {
  assert.equal(canMakeScene(scene), true);
  assert.equal(canMakeScene({ ...scene, kind: "hook" }), false);
  assert.equal(canMakeScene({ ...scene, photo: null }), false);
});

test("a talking scene needs the on-site picture first, a photo scene does not", () => {
  assert.equal(needsOnSiteFrame(scene), true);
  assert.equal(needsOnSiteFrame({ ...scene, kind: "photo", avatar: "none", line: "" }), false);
});

test("the on-site picture prompt puts the man in the real property, not over it", () => {
  const p = framePrompt(scene, "Front");
  assert.ok(p.includes("standing in THIS place"));
  assert.ok(p.includes("on the right side of the frame"));
  assert.ok(p.includes("no cut-out edges"));
  assert.ok(p.includes("Do not change the property"));
});

test("voiceover mode: the presenter does not speak and the clip has no sound", async () => {
  const { planScene, scenePrompt } = await import("./sceneVideo.ts");
  const scene = { n: 1, seconds: 6, kind: "avatar", photo: 1, avatar: "center", cue: "point at the gate", line: "Welcome to this property.", onScreen: "" };
  assert.equal(planScene(scene).audio, true);
  assert.equal(planScene({ ...scene, voiceover: true }).audio, false);
  const p = scenePrompt({ ...scene, voiceover: true }, "Front");
  assert.ok(p.includes("does not speak") && !p.includes("Welcome to this property"));
  assert.ok(scenePrompt(scene, "Front").includes("Welcome to this property"));
  assert.ok(p.length <= 1000);
});

test("simple move: free, silent, any length from 2 to 10 s, and the move reaches the AI prompt", async () => {
  const { planScene, scenePrompt } = await import("./sceneVideo.ts");
  const prop = { n: 2, seconds: 4, kind: "photo", photo: 2, avatar: "none", cue: "", line: "", onScreen: "", move: "pan-right" };
  const simple = planScene({ ...prop, mode: "simple" });
  assert.deepEqual([simple.model, simple.duration, simple.audio, simple.credits], ["simple", 4, false, 0]);
  assert.equal(planScene({ ...prop, mode: "simple", seconds: 30 }).duration, 10);
  assert.equal(planScene({ ...prop, mode: "ai" }).model, "gen4_turbo");
  assert.ok(scenePrompt({ ...prop, mode: "ai" }, "Hall").includes("left to right"));
});
