import { spawn } from "node:child_process";
import ffmpegPath from "ffmpeg-static";

export class JoinTimeoutError extends Error {}

/** Runs FFmpeg and stops it if it takes longer than the budget. */
export function runFfmpeg(args: string[], budgetMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!ffmpegPath) return reject(new Error("FFmpeg is not available on this server."));
    const p = spawn(ffmpegPath, ["-y", "-loglevel", "error", ...args], { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => { err = (err + d).slice(-2000); });
    const timer = setTimeout(() => { p.kill("SIGKILL"); reject(new JoinTimeoutError("Joining the clips took too long. Try again.")); }, budgetMs);
    p.on("error", (e) => { clearTimeout(timer); reject(e); });
    p.on("close", (code) => { clearTimeout(timer); if (code === 0) resolve(); else reject(new Error(`FFmpeg failed: ${err.trim().slice(-300)}`)); });
  });
}
