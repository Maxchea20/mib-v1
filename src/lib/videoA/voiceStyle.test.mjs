import test from "node:test";
import assert from "node:assert/strict";
import { cleanVoice, styledLine, DEFAULT_VOICE } from "./voiceStyle.ts";

test("unknown values fall back to the default and speed is kept in range", () => {
  assert.deepEqual(cleanVoice(null), DEFAULT_VOICE);
  assert.deepEqual(cleanVoice({ model: "evil", style: "x", speed: "abc" }), DEFAULT_VOICE);
  assert.equal(cleanVoice({ speed: 5 }).speed, 1.25);
  assert.equal(cleanVoice({ speed: 0.1 }).speed, 0.9);
  assert.equal(cleanVoice({ model: "eleven_v3", style: "energetic", speed: 1.1 }).model, "eleven_v3");
});

test("style tags are added only for models that read tags", () => {
  assert.equal(styledLine("Hello.", { model: "eleven_v3", style: "energetic", speed: 1 }), "[excited] Hello.");
  assert.equal(styledLine("Hello.", { model: "eleven_multilingual_v2", style: "energetic", speed: 1 }), "Hello.");
  assert.equal(styledLine("Hello.", { model: "eleven_v4", style: "calm", speed: 1 }), "Hello.");
});
