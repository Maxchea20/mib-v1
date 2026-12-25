import OpenAI, { toFile } from "openai";
import sharp from "sharp";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { PRESENTER_JPG_BASE64 } from "@/lib/presenter.generated";
import { POSTER_SIZE } from "@/lib/hookPoster";
import { parsePhotoUrl } from "@/lib/photoSize";
import { framePrompt, needsOnSiteFrame, planScene, scenePrompt, type SceneSpec } from "@/lib/sceneVideo";
import type { Scene } from "@/lib/director";
import { provider } from "@/lib/videoA/provider";
import { renderMoveClip } from "@/lib/videoA/render";
import { defaultMove, isMove } from "@/lib/videoA/cameraMove";
import { admin, FRAME_BUCKET, isId, PRESENTER_BUCKET, VIDEO_BUCKET } from "@/lib/videoA/server";

/*
|--------------------------------------------------------------------------
| ONE SCENE, ONE STEP AT A TIME
|--------------------------------------------------------------------------
|
| Each call does one short piece of work for one scene and saves where it got to, so the page can be
| refreshed, a failed scene is retried alone, and a repeated request never makes the scene twice:
|
|   pending -> [presenter scenes only] on-site picture made (stage "frame_done") -> YOU approve it ->
|   video started at the provider (stage "video", task id saved) -> polled until the clip is saved in
|   Storage (status "completed").
|
| Body: { approveFrame?: true, retry?: true, newFrame?: true }
|
*/

export const runtime = "nodejs";
export const maxDuration = 300;

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const STALE_MS = 4 * 60_000;

type SceneRow = { id: string; job_id: string; n: number; spec: Scene & { photoId: number; photoLabel: string }; status: string; stage: string | null; frame_url: string | null; provider_task_id: string | null; clip_path: string | null; attempts: number; updated_at: string };

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const { id } = await ctx.params;
  if (!isId(id)) return NextResponse.json({ error: "Bad scene id." }, { status: 400 });
  const body = await request.json().catch(() => ({}));
  const db = admin();

  const { data } = await db.from("video_a_scenes").select("*").eq("id", id).maybeSingle();
  let scene = data as SceneRow | null;
  if (!scene) return NextResponse.json({ error: "Scene not found." }, { status: 404 });
  const spec = scene.spec as SceneSpec & { photoId: number; photoLabel: string };
  const { data: job } = await db.from("video_a_jobs").select("id,property_id,status").eq("id", scene.job_id).single();
  if (!job) return NextResponse.json({ error: "Job not found." }, { status: 404 });

  const save = async (patch: Record<string, unknown>) => {
    const { data: row } = await db.from("video_a_scenes").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id).select("*").single();
    scene = (row as SceneRow) ?? scene;
    return scene!;
  };
  const reply = (s: SceneRow, extra: Record<string, unknown> = {}) => NextResponse.json({ ok: true, status: s.status, stage: s.stage, frame_url: s.frame_url, error: (s as unknown as { error_message?: string }).error_message ?? null, ...extra });

  if (scene.status === "completed" || scene.status === "merged") return reply(scene);

  // Retry: only a failed scene is reset. A presenter scene keeps its saved on-site picture unless a new one is asked for.
  if (body?.retry && scene.status === "failed") {
    const keepFrame = needsOnSiteFrame(spec) && !!scene.frame_url && !body?.newFrame;
    scene = await save({ status: "pending", stage: keepFrame ? "frame_done" : null, provider_task_id: null, error_message: null, ...(keepFrame ? {} : { frame_url: null }) });
  } else if (body?.newFrame && needsOnSiteFrame(spec) && scene.stage === "frame_done") {
    scene = await save({ stage: null, frame_url: null });
  }

  const fail = async (message: string) => reply(await save({ status: "failed", error_message: message.slice(0, 500) }), { failed: true });

  try {
    // ---- already started at the provider: ask how it is going
    if (scene.status === "processing" && scene.provider_task_id) {
      const r = await provider.poll(scene.provider_task_id);
      if (r.status === "working") return reply(scene, { working: true });
      if (r.status === "failed") return await fail(r.error || "The provider could not make this scene.");
      const clip = await fetch(r.clipUrl!);
      if (!clip.ok) return await fail("Could not download the clip from the provider.");
      const path = `video-a/${job.id}/scene-${scene.n}.mp4`;
      const up = await db.storage.from(VIDEO_BUCKET).upload(path, Buffer.from(await clip.arrayBuffer()), { contentType: "video/mp4", upsert: true });
      if (up.error) return await fail(`Could not save the clip: ${up.error.message}`);
      const done = await save({ status: "completed", stage: "saved", clip_path: path, error_message: null });
      const { data: all } = await db.from("video_a_scenes").select("status").eq("job_id", job.id);
      if ((all ?? []).every((s) => s.status === "completed")) await db.from("video_a_jobs").update({ status: "ready_to_merge" }).eq("id", job.id).in("status", ["draft", "generating", "failed"]);
      return reply(done, { saved: true });
    }

    // ---- someone else is already working on this step
    if ((scene.stage === "framing" || scene.stage === "starting") && Date.now() - new Date(scene.updated_at).getTime() < STALE_MS) return reply(scene, { busy: true });

    // ---- 1. presenter scenes: the picture of you at the property
    if (needsOnSiteFrame(spec) && !scene.frame_url) {
      await save({ status: "processing", stage: "framing", attempts: scene.attempts + 1, error_message: null });
      await db.from("video_a_jobs").update({ status: "generating" }).eq("id", job.id).in("status", ["draft", "failed", "ready_to_merge"]);
      const photo = await loadPhoto(db, job.property_id, spec.photoId);
      if (!photo) return await fail("Could not load the property photo.");
      const refs = await presenterRefs(db);
      const response = await openai.images.edit({
        model: "gpt-image-2",
        image: [...refs, await toFile(photo, "property.jpg", { type: "image/jpeg" })],
        prompt: framePrompt(spec, spec.photoLabel, refs.length),
        size: POSTER_SIZE as "1024x1024",
        quality: "medium",
      });
      const b64 = response.data?.[0]?.b64_json;
      if (!b64) return await fail("The on-site picture was not made. Try again.");
      const path = `video-a/${job.id}/frame-${scene.n}-${Date.now()}.png`;
      const up = await db.storage.from(FRAME_BUCKET).upload(path, Buffer.from(b64, "base64"), { contentType: "image/png", upsert: false });
      if (up.error) return await fail(`Could not save the picture: ${up.error.message}`);
      const url = db.storage.from(FRAME_BUCKET).getPublicUrl(path).data?.publicUrl;
      return reply(await save({ status: "processing", stage: "frame_done", frame_url: url }), { needsApproval: true });
    }
    if (needsOnSiteFrame(spec) && !body?.approveFrame) return reply(scene, { needsApproval: true });

    // ---- 2. start the video at the provider
    await save({ status: "processing", stage: "starting", attempts: scene.attempts + (scene.stage === "frame_done" || !needsOnSiteFrame(spec) ? 1 : 0) });
    await db.from("video_a_jobs").update({ status: "generating" }).eq("id", job.id).in("status", ["draft", "failed", "ready_to_merge"]);
    const source = needsOnSiteFrame(spec) ? Buffer.from(await (await fetch(scene.frame_url!)).arrayBuffer()) : await loadPhoto(db, job.property_id, spec.photoId);
    if (!source) return await fail("Could not load the picture for this scene.");
    const frame = await sharp(source).rotate().resize(720, 1280, { fit: "cover", position: "centre" }).jpeg({ quality: 90 }).toBuffer();
    const plan = planScene(spec);
    if (plan.model === "simple") {
      // SIMPLE MOVE: made right here, free, no provider and nothing to wait for.
      const move = isMove(spec.move) ? spec.move : defaultMove(scene.n - 1, spec.avatar !== "none");
      const clipBuf = await renderMoveClip(await sharp(source).rotate().resize(1080, 1920, { fit: "cover", position: "centre" }).jpeg({ quality: 92 }).toBuffer(), move, plan.duration);
      const path = `video-a/${job.id}/scene-${scene.n}.mp4`;
      const up = await db.storage.from(VIDEO_BUCKET).upload(path, clipBuf, { contentType: "video/mp4", upsert: true });
      if (up.error) return await fail(`Could not save the clip: ${up.error.message}`);
      const done = await save({ status: "completed", stage: "saved", provider: "simple", clip_path: path, error_message: null });
      const { data: all } = await db.from("video_a_scenes").select("status").eq("job_id", job.id);
      if ((all ?? []).every((x) => x.status === "completed")) await db.from("video_a_jobs").update({ status: "ready_to_merge" }).eq("id", job.id).in("status", ["draft", "generating", "failed"]);
      return reply(done, { saved: true });
    }
    const { taskId } = await provider.start({ frameDataUrl: `data:image/jpeg;base64,${frame.toString("base64")}`, prompt: scenePrompt(spec, spec.photoLabel), plan });
    return reply(await save({ status: "processing", stage: "video", provider: provider.name, provider_task_id: taskId }), { working: true });
  } catch (error) {
    console.error("VIDEO A SCENE STEP ERROR:", error);
    return await fail(error instanceof Error ? error.message : "The scene step failed.");
  }
}

async function loadPhoto(db: ReturnType<typeof admin>, propertyId: number, photoId: number): Promise<Buffer | null> {
  const { data } = await db.from("property_photos").select("image_url").eq("id", photoId).eq("property_id", propertyId).maybeSingle();
  const url = String(data?.image_url ?? "");
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url || !base || !url.startsWith(`${base}/storage/`)) return null;
  const p = parsePhotoUrl(url);
  let res = p ? await fetch(`${p.base}${p.verticalPath}`).catch(() => null) : null;
  if (!res?.ok) res = await fetch(url).catch(() => null);
  return res?.ok ? Buffer.from(await res.arrayBuffer()) : null;
}

/** Your reference photos from the private bucket (up to 3 are sent). Falls back to the built-in presenter photo. */
async function presenterRefs(db: ReturnType<typeof admin>) {
  const { data } = await db.from("presenter_profile").select("photo_paths").eq("id", 1).maybeSingle();
  const paths: string[] = Array.isArray(data?.photo_paths) ? data.photo_paths.slice(0, 3) : [];
  const files = [];
  for (const path of paths) {
    const dl = await db.storage.from(PRESENTER_BUCKET).download(path);
    if (dl.data) files.push(await toFile(Buffer.from(await dl.data.arrayBuffer()), "presenter.jpg", { type: "image/jpeg" }));
  }
  if (files.length === 0) files.push(await toFile(Buffer.from(PRESENTER_JPG_BASE64, "base64"), "presenter.jpg", { type: "image/jpeg" }));
  return files;
}
