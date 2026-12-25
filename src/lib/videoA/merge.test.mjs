import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import ffmpegPath from "ffmpeg-static";
import { audioSeconds, fitSpeed, mergeArgs, mergeClips, runFfmpeg } from "./merge.ts";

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

test("narration replaces the clip sound, is sped up only when too long, and keeps the scene length", async () => {
  assert.equal(fitSpeed(3, 6), 1);
  assert.ok(fitSpeed(8, 6) > 1 && fitSpeed(8, 6) <= 1.3);
  assert.equal(fitSpeed(30, 6), 1.3);
  const dir = mkdtempSync(join(tmpdir(), "mergeV-"));
  const clip = join(dir, "clip.mp4");
  const voice = join(dir, "voice.mp3");
  await runFfmpeg(["-f", "lavfi", "-i", "testsrc=size=720x1280:rate=30", "-t", "6", "-pix_fmt", "yuv420p", "-c:v", "libx264", clip]);
  await runFfmpeg(["-f", "lavfi", "-i", "sine=frequency=300:sample_rate=44100", "-t", "7", "-c:a", "libmp3lame", voice]);
  const vs = await audioSeconds(voice);
  assert.ok(Math.abs(vs - 7) < 0.3, `voice ${vs}`);
  const args = mergeArgs([{ path: clip, seconds: 6, hasAudio: false, voicePath: voice, voiceSeconds: vs }], "out.mp4").join(" ");
  assert.ok(args.includes("[1:a]") && args.includes("atempo") && args.includes("adelay=250|250"));
  const out = join(dir, "final.mp4");
  await mergeClips([{ path: clip, seconds: 6, hasAudio: false, voicePath: voice, voiceSeconds: vs }], out);
  assert.ok(Math.abs(duration(out) - 6) < 0.4, `duration ${duration(out)}`);
  assert.ok(spawnSync(ffmpegPath, ["-i", out], { encoding: "utf8" }).stderr.includes("Audio:"));
});

test("the narration is brought up to a clear level", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mergeL-"));
  const clip = join(dir, "clip.mp4");
  const quiet = join(dir, "quiet.mp3");
  await runFfmpeg(["-f", "lavfi", "-i", "testsrc=size=720x1280:rate=30", "-t", "6", "-pix_fmt", "yuv420p", "-c:v", "libx264", clip]);
  await runFfmpeg(["-f", "lavfi", "-i", "sine=frequency=300:sample_rate=44100", "-af", "volume=-18dB", "-t", "4", "-c:a", "libmp3lame", quiet]);
  const peak = (f) => Number(/max_volume: (-?[\d.]+) dB/.exec(spawnSync(ffmpegPath, ["-i", f, "-af", "volumedetect", "-vn", "-f", "null", "-"], { encoding: "utf8" }).stderr)?.[1]);
  const before = peak(quiet);
  const out = join(dir, "final.mp4");
  await mergeClips([{ path: clip, seconds: 6, hasAudio: false, voicePath: quiet, voiceSeconds: 4, voiceTempo: 1.1 }], out);
  const after = peak(out);
  assert.ok(after > before + 6, `before ${before} after ${after}`);
  assert.ok(after <= -0.5, `no clipping ${after}`);
});
