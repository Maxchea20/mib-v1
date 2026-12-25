import { NextResponse } from "next/server";
import { createClient as createAdmin } from "@supabase/supabase-js";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { requireUser } from "@/lib/apiAuth";
import { createClient } from "@/lib/supabase/server";
import { joinArgs, joinedSeconds, type JoinStyle } from "@/lib/walkthrough/models";
import { JoinTimeoutError, runFfmpeg } from "@/lib/walkthrough/ffmpeg";

/*
| WALKTHROUGH, JOIN. Joins the saved clips of one batch, in the order given, into one silent 9:16 video and
| stores it like every other MIB video (bucket ai-videos, table ai_video_projects), so it shows up in the
| Video tab and the Share tab. The single clips are removed afterwards.
*/

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
const BUDGET_MS = 200_000;
const BUCKET = "ai-videos";

const admin = () => createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const bad = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);

export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("Invalid request."); }

  const propertyId = Number(body.propertyId);
  const style: JoinStyle = body.style === "fade" ? "fade" : "cut";
  const list = Array.isArray(body.clips) ? body.clips : [];
  if (!Number.isSafeInteger(propertyId) || propertyId <= 0 || !isUuid(body.batch)) return bad("Invalid request.");
  const clips = list.map((c) => ({ n: Number((c as { n?: unknown }).n), seconds: Number((c as { seconds?: unknown }).seconds) }));
  if (clips.length < 1 || clips.length > 12) return bad("Choose between 1 and 12 clips.");
  if (clips.some((c) => !Number.isInteger(c.n) || c.n < 1 || c.n > 12 || !(c.seconds >= 1 && c.seconds <= 15))) return bad("A clip number or length is not valid.");
  if (new Set(clips.map((c) => c.n)).size !== clips.length) return bad("A clip was listed twice.");

  const supabase = await createClient();
  const { data: listing } = await supabase.from("properties").select("id").eq("id", propertyId).single();
  if (!listing) return bad("Listing not found.", 404);

  const db = admin();
  const { data: project, error: insertError } = await db.from("ai_video_projects").insert({ property_id: propertyId, status: "generating", clip_count: clips.length, final_video_url: null, completed_at: null, error_message: null }).select("id").single();
  if (insertError || !project) return bad("Could not start the video.", 500);
  const fail = (message: string) => db.from("ai_video_projects").update({ status: "failed", error_message: message.slice(0, 500) }).eq("id", project.id);

  const dir = await mkdtemp(path.join(tmpdir(), "walkthrough-"));
  const stored = clips.map((c) => `property-${propertyId}/walkthrough/${body.batch}/clip-${c.n}.mp4`);
  try {
    const files: { path: string; seconds: number }[] = [];
    for (let i = 0; i < clips.length; i++) {
      const dl = await db.storage.from(BUCKET).download(stored[i]);
      if (dl.error || !dl.data) throw new Error(`Clip ${clips[i].n} is missing. Make it again first.`);
      const file = path.join(dir, `clip-${i}.mp4`);
      await writeFile(file, Buffer.from(await dl.data.arrayBuffer()));
      files.push({ path: file, seconds: clips[i].seconds });
    }
    const out = path.join(dir, "final.mp4");
    await runFfmpeg(joinArgs(files, style, out), BUDGET_MS);
    const video = await readFile(out);

    const storagePath = `property-${propertyId}/projects/${project.id}/final-video.mp4`;
    const up = await db.storage.from(BUCKET).upload(storagePath, video, { contentType: "video/mp4", upsert: true });
    if (up.error) throw new Error(`Upload failed: ${up.error.message}`);
    const completedAt = new Date().toISOString();
    const { data: pub } = db.storage.from(BUCKET).getPublicUrl(storagePath);
    const url = `${pub.publicUrl}?v=${encodeURIComponent(completedAt)}`;
    await db.from("ai_video_projects").update({ status: "completed", final_video_url: url, completed_at: completedAt, error_message: null }).eq("id", project.id);
    await db.storage.from(BUCKET).remove(stored).catch(() => {});
    return NextResponse.json({ ok: true, projectId: project.id, url, seconds: joinedSeconds(files, style), bytes: video.length });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Joining failed.";
    await fail(message);
    return bad(message, e instanceof JoinTimeoutError ? 504 : 500);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
