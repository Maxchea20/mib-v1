import { mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runFfmpeg } from "./merge";
import { zoompanFilter, type CameraMove } from "./cameraMove";

/** SIMPLE MOVE: turn one picture into a 720x1280 silent clip with an exact camera move. Free, no AI. */
export async function renderMoveClip(picture: Buffer, move: CameraMove, seconds: number, budgetMs = 120_000): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), "videoA-move-"));
  try {
    const src = join(dir, "in.jpg");
    const out = join(dir, "out.mp4");
    await writeFile(src, picture);
    const frames = Math.max(2, Math.round(seconds * 30));
    await runFfmpeg(["-i", src, "-vf", zoompanFilter(move, seconds), "-frames:v", String(frames), "-r", "30", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-an", "-movflags", "+faststart", out], budgetMs);
    return await readFile(out);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
