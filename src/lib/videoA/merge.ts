import { spawn } from "node:child_process";
import ffmpegPath from "ffmpeg-static";

/*
|--------------------------------------------------------------------------
| VIDEO A: MERGE THE SAVED SCENES IN ORDER
|--------------------------------------------------------------------------
|
| Takes the scene clips (already downloaded to disk) in scene order and joins them into one
| vertical 9:16 MP4. Different providers make clips that differ a little (size, speed, with or
| without sound), so every clip is first made the same: 720x1280, 30 frames a second, stereo
| sound (silent clips get silent sound), then they are joined.
|
*/

/** voicePath/voiceSeconds: a narration file (your cloned voice) that replaces this clip's own sound. */
export type MergeClip = { path: string; seconds: number; hasAudio: boolean; voicePath?: string; voiceSeconds?: number; voiceTempo?: number };

/** How much faster a narration may be played to fit its scene (1.3 = 30% faster still sounds natural). */
export const MAX_SPEEDUP = 1.3;
const VOICE_DELAY_MS = 250;
/** Voice clean-up and loudness for social video: remove rumble, even out loud and soft words, bring it to about -16 LUFS, never clip. */
export const VOICE_LEVEL = "highpass=f=80,acompressor=threshold=-20dB:ratio=3:attack=5:release=80,loudnorm=I=-16:TP=-1.5:LRA=9";

/** Playback speed that fits a narration of `voiceSeconds` into `sceneSeconds` (never slower than normal). */
export function fitSpeed(voiceSeconds: number, sceneSeconds: number): number {
  const room = sceneSeconds - VOICE_DELAY_MS / 1000 - 0.1;
  if (!(voiceSeconds > 0) || !(room > 0) || voiceSeconds <= room) return 1;
  return Math.min(MAX_SPEEDUP, voiceSeconds / room);
}

export const OUT_W = 720;
export const OUT_H = 1280;

/** The ffmpeg arguments (pure, so they can be checked without running anything). */
export function mergeArgs(clips: MergeClip[], outPath: string): string[] {
  const args: string[] = [];
  for (const c of clips) args.push("-i", c.path);
  // narration files come after all the clips, in scene order
  const voiceInput = new Map<number, number>();
  clips.forEach((c, i) => { if (c.voicePath) { voiceInput.set(i, clips.length + voiceInput.size); args.push("-i", c.voicePath); } });
  const parts: string[] = [];
  clips.forEach((c, i) => {
    const d = c.seconds.toFixed(2);
    parts.push(`[${i}:v]trim=duration=${d},setpts=PTS-STARTPTS,scale=${OUT_W}:${OUT_H}:force_original_aspect_ratio=increase,crop=${OUT_W}:${OUT_H},fps=30,setsar=1,format=yuv420p[v${i}]`);
    const vi = voiceInput.get(i);
    // voiceTempo = the owner's chosen speaking speed; the fit speed-up is worked out on the already-sped-up length
    const base = c.voiceTempo && c.voiceTempo > 0 ? c.voiceTempo : 1;
    const speed = c.voiceSeconds ? base * fitSpeed(c.voiceSeconds / base, c.seconds) : 1;
    parts.push(
      vi !== undefined
        ? `[${vi}:a]${Math.abs(speed - 1) > 0.001 ? `atempo=${speed.toFixed(3)},` : ""}${VOICE_LEVEL},aresample=44100,aformat=channel_layouts=stereo,adelay=${VOICE_DELAY_MS}|${VOICE_DELAY_MS},apad=whole_dur=${d},atrim=duration=${d},asetpts=PTS-STARTPTS[a${i}]`
        : c.hasAudio
        ? `[${i}:a]atrim=duration=${d},asetpts=PTS-STARTPTS,aresample=44100,aformat=channel_layouts=stereo,apad=whole_dur=${d},atrim=duration=${d}[a${i}]`
        : `anullsrc=r=44100:cl=stereo,atrim=duration=${d},asetpts=PTS-STARTPTS[a${i}]`,
    );
  });
  parts.push(`${clips.map((_, i) => `[v${i}][a${i}]`).join("")}concat=n=${clips.length}:v=1:a=1[v][a]`);
  args.push("-filter_complex", parts.join(";"), "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "24", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", outPath);
  return args;
}

export class MergeTimeoutError extends Error {}

export function runFfmpeg(args: string[], budgetMs = 50_000): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!ffmpegPath) return reject(new Error("FFmpeg is not available on this server."));
    const p = spawn(ffmpegPath, ["-y", "-loglevel", "error", ...args], { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => { err = (err + d).slice(-2000); });
    const timer = setTimeout(() => { p.kill("SIGKILL"); reject(new MergeTimeoutError("Joining the scenes took too long. Try again.")); }, budgetMs);
    p.on("error", (e) => { clearTimeout(timer); reject(e); });
    p.on("close", (code) => { clearTimeout(timer); if (code === 0) resolve();
      else reject(new Error(`FFmpeg failed: ${err.trim().slice(-300)}`)); });
  });
}

export async function mergeClips(clips: MergeClip[], outPath: string, budgetMs = 50_000): Promise<void> {
  if (clips.length < 1) throw new Error("There are no scenes to join.");
  await runFfmpeg(mergeArgs(clips, outPath), budgetMs);
}

/** Length of an audio file in seconds (ffmpeg prints it; there is no ffprobe on the server). */
export function audioSeconds(path: string): Promise<number> {
  return new Promise((resolve, reject) => {
    if (!ffmpegPath) return reject(new Error("FFmpeg is not available on this server."));
    const p = spawn(ffmpegPath, ["-hide_banner", "-i", path], { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => { err = (err + d).slice(-4000); });
    p.on("error", reject);
    p.on("close", () => {
      const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(err);
      if (m) resolve(Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]));
      else reject(new Error("Could not read the narration length."));
    });
  });
}
