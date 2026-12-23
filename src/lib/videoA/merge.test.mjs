import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import ffmpegPath from "ffmpeg-static";
import { mergeArgs, mergeClips, runFfmpeg } from "./merge.ts";

function duration(file) {
  const r = spawnSync(ffmpegPath, ["-i", file], { encoding: "utf8" });
  const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(r.stderr);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : NaN;
}

test("the arguments follow the scene order and make silent clips silent", () => {
  const a = mergeArgs([{ path: "a.mp4", seconds: 6, hasAudio: true }, { path: "b.mp4", seconds: 5, hasAudio: false }], "out.mp4").join(" ");
  assert.ok(a.indexOf("a.mp4") < a.indexOf("b.mp4"));
  assert.ok(a.includes("[0:a]"));
  assert.ok(a.includes("anullsrc"));
  assert.ok(a.includes("concat=n=2:v=1:a=1"));
});

test("clips of different sizes, speeds and sound are joined into one 720x1280 video", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mergeA-"));
  const talk = join(dir, "talk.mp4"); // 1280x720 sideways, 24fps, with sound, 4s
  const motion = join(dir, "motion.mp4"); // 720x1280, 30fps, no sound, 5s
  await runFfmpeg(["-f", "lavfi", "-i", "testsrc=size=1280x720:rate=24", "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000", "-t", "4", "-pix_fmt", "yuv420p", "-c:v", "libx264", "-c:a", "aac", talk]);
  await runFfmpeg(["-f", "lavfi", "-i", "testsrc=size=720x1280:rate=30", "-t", "5", "-pix_fmt", "yuv420p", "-c:v", "libx264", motion]);
  const out = join(dir, "final.mp4");
  await mergeClips([{ path: talk, seconds: 4, hasAudio: true }, { path: motion, seconds: 5, hasAudio: false }, { path: talk, seconds: 4, hasAudio: true }], out);
  assert.ok(existsSync(out) && statSync(out).size > 1000);
  const d = duration(out);
  assert.ok(Math.abs(d - 13) < 0.5, `duration ${d}`);
  const info = spawnSync(ffmpegPath, ["-i", out], { encoding: "utf8" }).stderr;
  assert.ok(info.includes("720x1280"), "size");
  assert.ok(info.includes("Audio:"), "has audio");
});
