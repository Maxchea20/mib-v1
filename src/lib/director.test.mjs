import test from "node:test";
import assert from "node:assert/strict";
import { factsFor, allowedNumbers, parseSheet, validateSheet, spokenUnits, maxUnits, flowPrompt, avatarToolText, sheetText } from "./director.ts";

const listing = { title: "Taman Golf semi-D", price: 1800000, area: "Taman Golf", city: "Ipoh", built_up: "4,700 sqft", bedrooms: "5", bathrooms: "5", tenure: "Freehold" };

const good = {
  title: "Taman Golf semi-D",
  scenes: [
    { n: 1, seconds: 2, kind: "hook", photo: null, avatar: "none", cue: "", line: "", onScreen: "RM1.8M" },
    { n: 2, seconds: 6, kind: "avatar", photo: 1, avatar: "right", cue: "point left at the house", line: "This semi-D in Taman Golf has 5 bedrooms and 5 bathrooms.", onScreen: "5 BEDS | 5 BATHS" },
    { n: 3, seconds: 6, kind: "avatar", photo: 2, avatar: "center", cue: "look at camera", line: "It is freehold, with 4,700 sqft built-up.", onScreen: "FREEHOLD" },
    { n: 4, seconds: 6, kind: "end", photo: 1, avatar: "center", cue: "smile", line: "Ask Max for a viewing today.", onScreen: "ASK MAX" },
  ],
};
const opts = () => ({ lang: "en", seconds: 20, photoCount: 3, allowed: allowedNumbers(factsFor(listing), listing) });

test("facts come only from the listing fields", () => {
  const f = factsFor(listing);
  assert.ok(f.includes("Price: RM 1,800,000"));
  assert.ok(f.some((x) => x.startsWith("Area: Taman Golf")));
  assert.ok(!f.some((x) => x.startsWith("Facing")));
});

test("a good sheet passes", () => {
  assert.deepEqual(validateSheet(good, opts()), []);
});

test("an invented number is caught, a real one in short price form is allowed", () => {
  const bad = structuredClone(good);
  bad.scenes[1].line = "It has 6 bedrooms and is priced at RM1.8M.";
  const errs = validateSheet(bad, opts());
  assert.ok(errs.some((e) => e.includes("6")), errs.join("|"));
  assert.ok(!errs.some((e) => e.includes("1.8")));
});

test("a line that is too long, a long talking scene, and a bad hook are caught", () => {
  const bad = structuredClone(good);
  bad.scenes[2].line = "This line has far too many words in it for anyone to say clearly in only six seconds of speaking time.";
  bad.scenes[0].seconds = 5;
  bad.scenes[3].seconds = 12;
  const errs = validateSheet(bad, { ...opts(), seconds: 25 });
  assert.ok(errs.some((e) => e.includes("Scene 3") && e.includes("too long")));
  assert.ok(errs.some((e) => e.includes("Scene 1")));
  assert.ok(errs.some((e) => e.includes("Scene 4") && e.includes("longer than")));
});

test("a photo that does not exist is caught", () => {
  const bad = structuredClone(good);
  bad.scenes[1].photo = 9;
  assert.ok(validateSheet(bad, opts()).some((e) => e.includes("photo 9")));
});

test("speech rate: Chinese counts characters", () => {
  assert.equal(spokenUnits("你好，这是一间房子。", "zh"), 8);
  assert.equal(maxUnits(5, "zh"), 20);
  assert.equal(maxUnits(5, "en"), 12);
});

test("parseSheet reads json even inside a code fence, and rejects junk", () => {
  const s = parseSheet("```json\n" + JSON.stringify(good) + "\n```");
  assert.equal(s.scenes.length, 4);
  assert.equal(parseSheet("not json"), null);
});

test("the prompts lock the background and carry the exact line", () => {
  const f = flowPrompt(good.scenes[1], "Front");
  assert.ok(f.includes("LOCK"));
  assert.ok(f.includes("ONLY background"));
  assert.ok(f.includes('"This semi-D in Taman Golf has 5 bedrooms and 5 bathrooms."'));
  const a = avatarToolText(good.scenes[1], "Front");
  assert.ok(a.includes("upload photo 1"));
  assert.ok(a.includes("Presenter: on the right"));
  assert.ok(sheetText(good, ["Front", "Porch"]).includes("SCENE 4"));
});

test("in a property video every scene after the hook needs a photo", () => {
  const bad = structuredClone(good);
  bad.scenes[3].photo = null;
  assert.ok(validateSheet(bad, opts()).some((e) => e.includes("Scene 4") && e.includes("photo")));
});

test("Video A has no hook scene and every scene is a real clip", () => {
  const sheet = structuredClone(good);
  sheet.scenes[0] = { n: 1, seconds: 6, kind: "avatar", photo: 1, avatar: "left", cue: "look at camera", line: "Looking for a family home in Ipoh?", onScreen: "" };
  assert.deepEqual(validateSheet(sheet, { ...opts(), seconds: 6 + 6 + 6 + 6, noHook: true }).filter((e) => e.includes("hook")), []);
  assert.ok(validateSheet(good, { ...opts(), noHook: true }).some((e) => e.includes("no hook-poster scene")));
});

test("the camera move and the way a scene is made survive parsing; bad values are dropped", () => {
  const raw = JSON.stringify({ title: "T", scenes: [{ n: 1, seconds: 4, kind: "photo", photo: 1, avatar: "none", line: "", onScreen: "", move: "tilt-down", mode: "simple" }, { n: 2, seconds: 4, kind: "photo", photo: 2, avatar: "none", line: "", onScreen: "", move: "fly", mode: "magic" }] });
  const s = parseSheet(raw);
  assert.equal(s.scenes[0].move, "tilt-down");
  assert.equal(s.scenes[0].mode, "simple");
  assert.equal(s.scenes[1].move, undefined);
  assert.equal(s.scenes[1].mode, undefined);
});
