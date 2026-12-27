import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import ffmpegPath from "ffmpeg-static";
import { MODELS, MOVES, MOVE_IDS, STRENGTHS, isStrength, clipBody, clipPrompt, creditsFor, defaultMove, isModel, isMove, joinArgs, joinedSeconds, snapSeconds } from "./models.ts";
import { runFfmpeg } from "./ffmpeg.ts";

test("every model has a price and snaps a length to one it accepts", () => {
  assert.equal(MODELS.length, 4);
  assert.equal(snapSeconds("gen4_turbo", 30), 10);
  assert.equal(snapSeconds("gen4_turbo", 1), 2);
  assert.equal(snapSeconds("kling3.0_standard", 2), 3);
  assert.equal(snapSeconds("hailuo3_lite", 2), 4);
  assert.equal(snapSeconds("veo3.1_fast", 5), 4);        // only 4, 6 or 8
  assert.equal(snapSeconds("veo3.1_fast", 7), 6);
  assert.equal(snapSeconds("veo3.1_fast", 100), 8);
  assert.equal(snapSeconds("gen4_turbo", Number.NaN), 4);
});

test("credits are the listed price per second times the length that is really sent", () => {
  assert.equal(creditsFor("gen4_turbo", 4), 20);
  assert.equal(creditsFor("hailuo3_lite", 5), 20);
  assert.equal(creditsFor("kling3.0_standard", 4), 36);
  assert.equal(creditsFor("veo3.1_fast", 5), 40);        // snapped to 4 s at 10 a second
});

test("the request for each model is silent, vertical and uses only allowed fields", () => {
  const img = "data:image/jpeg;base64,AAAA";
  for (const m of MODELS) {
    const b = clipBody(m.id, img, "p", 4);
    assert.equal(b.model, m.id);
    assert.equal(b.promptImage, img);
    assert.ok(b.duration >= m.min && b.duration <= m.max);
    assert.ok(b.audio !== true, "never asks for sound");
  }
  assert.equal(clipBody("hailuo3_lite", img, "p", 4).ratio, "9:16");
  assert.equal(clipBody("gen4_turbo", img, "p", 4).ratio, "720:1280");
  assert.equal(clipBody("veo3.1_fast", img, "p", 4).audio, false);
  assert.equal(clipBody("kling3.0_standard", img, "p", 4).audio, false);
  assert.ok(!("audio" in clipBody("gen4_turbo", img, "p", 4)));
});

test("validators and defaults", () => {
  assert.ok(isModel("veo3.1_fast") && !isModel("gen3") && !isModel(undefined));
  assert.ok(isMove("pan-left") && !isMove("fly"));
  assert.equal(MOVE_IDS.length, 17);
  assert.ok(isStrength("strong") && !isStrength("max"));
  assert.notEqual(defaultMove(0), defaultMove(1));
  assert.equal(defaultMove(6), defaultMove(0));
});

test("the prompt names the move and forbids changing the room", () => {
  const p = clipPrompt("pan-right");
  assert.ok(p.includes("left to right"));
  assert.ok(/do not add, remove, move or change/i.test(p));
  assert.ok(/No people/.test(p));
});

test("every move has words for every strength, and a stronger strength asks for more", () => {
  assert.equal(STRENGTHS.length, 3);
  for (const m of MOVE_IDS) {
    assert.ok(MOVES[m].label);
    for (const st of ["subtle", "normal", "strong"]) assert.ok(MOVES[m][st].length > 20, `${m} ${st}`);
    if (m !== "still") assert.notEqual(MOVES[m].subtle, MOVES[m].strong, m);
  }
  const subtle = clipPrompt("zoom-in", "subtle"), strong = clipPrompt("zoom-in", "strong");
  assert.ok(/very slow/i.test(subtle) && !/very slow/i.test(strong));
  assert.ok(/double/.test(strong));
  // every strength still forbids changing the room
  for (const st of ["subtle", "normal", "strong"]) assert.ok(/do not add, remove, move or change/i.test(clipPrompt("orbit-left", st)), st);
  assert.equal(clipPrompt("pan-left"), clipPrompt("pan-left", "normal"));
  assert.ok(clipPrompt("whip-pan", "strong").includes("motion blur"));
});

test("joining: cut adds the lengths, fade overlaps by 0.3 s", () => {
  const clips = [{ path: "a", seconds: 4 }, { path: "b", seconds: 5 }, { path: "c", seconds: 4 }];
  assert.equal(joinedSeconds(clips, "cut"), 13);
  assert.equal(joinedSeconds(clips, "fade"), 12.4);
  const cut = joinArgs(clips, "cut", "o.mp4").join(" ");
  assert.ok(cut.includes("concat=n=3:v=1:a=0") && cut.includes("-an"));
  const fade = joinArgs(clips, "fade", "o.mp4").join(" ");
  assert.ok(fade.includes("xfade=transition=fade:duration=0.3:offset=3.70") && fade.includes("offset=8.40"));
  assert.ok(joinArgs([clips[0]], "fade", "o.mp4").join(" ").includes("[v0]null[v]"));
});

test("clips of different shapes are really joined into one 720x1280 video", async () => {
  const dir = mkdtempSync(join(tmpdir(), "wt-"));
  const make = (name, size, rate, secs) => { const f = join(dir, name); const r = spawnSync(ffmpegPath, ["-y", "-f", "lavfi", "-i", `testsrc2=size=${size}:rate=${rate}`, "-t", String(secs), "-pix_fmt", "yuv420p", f]); assert.equal(r.status, 0); return f; };
  const clips = [{ path: make("a.mp4", "1280x720", 24, 3), seconds: 2 }, { path: make("b.mp4", "720x1280", 30, 3), seconds: 2.5 }, { path: make("c.mp4", "960x960", 25, 3), seconds: 2 }];
  for (const style of ["cut", "fade"]) {
    const out = join(dir, `${style}.mp4`);
    await runFfmpeg(joinArgs(clips, style, out), 60_000);
    const info = spawnSync(ffmpegPath, ["-i", out], { encoding: "utf8" }).stderr;
    assert.ok(info.includes("720x1280"), `${style} size`);
    assert.ok(!info.includes("Audio:"), `${style} is silent`);
    const m = /Duration: 00:00:(\d+\.\d+)/.exec(info);
    assert.ok(Math.abs(Number(m[1]) - joinedSeconds(clips, style)) < 0.2, `${style} duration ${m[1]}`);
  }
});

test("every prompt fits Runway's 1,000-character limit and strong moves are described in detail", () => {
  for (const m of MOVE_IDS) for (const st of ["subtle", "normal", "strong"]) assert.ok(clipPrompt(m, st).length <= 1000, `${m} ${st}`);
  for (const m of MOVE_IDS) if (m !== "still") {
    assert.ok(MOVES[m].strong.length > MOVES[m].normal.length, m);
    assert.match(clipPrompt(m, "strong"), /constant, clearly visible motion/);
  }
});
