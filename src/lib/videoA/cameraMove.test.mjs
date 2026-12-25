import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import ffmpegPath from "ffmpeg-static";
import { MOVE_IDS, MOVES, defaultMove, isMove, moveText, previewTransforms, zoompanFilter } from "./cameraMove.ts";
import { renderMoveClip } from "./render.ts";

test("every move has a label, a prompt sentence and a filter", () => {
  assert.equal(MOVE_IDS.length, 7);
  for (const m of MOVE_IDS) {
    assert.ok(MOVES[m].label && moveText(m).length > 10);
    assert.ok(zoompanFilter(m, 5).includes("zoompan"));
  }
  assert.ok(isMove("pan-left") && !isMove("fly"));
  assert.equal(moveText(undefined), MOVES.still.text);
});

test("pan left to right starts at the left edge and ends at the right edge; zoom in grows", () => {
  const p = previewTransforms("pan-right", 360, 640);
  assert.ok(p.from.startsWith("translate(0px"));
  assert.ok(p.to.includes("translate(-72px")); // (1.2-1)*360 = 72
  const z = previewTransforms("zoom-in", 360, 640);
  assert.ok(z.from.includes("scale(1)") && z.to.includes("scale(1.22)"));
});

test("defaults vary and presenters stay gentle", () => {
  assert.notEqual(defaultMove(0, false), defaultMove(1, false));
  assert.ok(["zoom-in", "still"].includes(defaultMove(3, true)));
});

test("a simple move renders a 720x1280 clip that really moves", async () => {
  const dir = mkdtempSync(join(tmpdir(), "camMove-"));
  const img = join(dir, "a.jpg");
  const r = spawnSync(ffmpegPath, ["-y", "-f", "lavfi", "-i", "testsrc2=size=1080x1920:rate=1", "-frames:v", "1", img]);
  assert.equal(r.status, 0);
  const { readFileSync } = await import("node:fs");
  const clip = await renderMoveClip(readFileSync(img), "pan-right", 3);
  const file = join(dir, "clip.mp4");
  writeFileSync(file, clip);
  const info = spawnSync(ffmpegPath, ["-i", file], { encoding: "utf8" }).stderr;
  assert.ok(info.includes("720x1280"), "size");
  const m = /Duration: 00:00:(\d+\.\d+)/.exec(info);
  assert.ok(m && Math.abs(Number(m[1]) - 3) < 0.15, `duration ${m?.[1]}`);
  const hash = (t) => spawnSync(ffmpegPath, ["-ss", String(t), "-i", file, "-frames:v", "1", "-f", "md5", "-"], { encoding: "utf8" }).stdout;
  assert.notEqual(hash(0), hash(2.8), "the first and last frames differ");
});
