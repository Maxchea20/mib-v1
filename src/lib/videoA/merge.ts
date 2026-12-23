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

export type MergeClip = { path: string; seconds: number; hasAudio: boolean };

export const OUT_W = 720;
export const OUT_H = 1280;

/** The ffmpeg arguments (pure, so they can be checked without running anything). */
export function mergeArgs(clips: MergeClip[], outPath: string): string[] {
  const args: string[] = [];
  for (const c of clips) args.push("-i", c.path);
  const parts: string[] = [];
  clips.forEach((c, i) => {
    const d = c.seconds.toFixed(2);
    parts.push(`[${i}:v]trim=duration=${d},setpts=PTS-STARTPTS,scale=${OUT_W}:${OUT_H}:force_original_aspect_ratio=increase,crop=${OUT_W}:${OUT_H},fps=30,setsar=1,format=yuv420p[v${i}]`);
    parts.push(
      c.hasAudio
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
