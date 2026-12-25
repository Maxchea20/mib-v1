import { mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { planScene, type SceneSpec } from "@/lib/sceneVideo";
import { cleanVoice } from "@/lib/videoA/voiceStyle";
import { audioSeconds, mergeClips, MergeTimeoutError, type MergeClip } from "@/lib/videoA/merge";
import { admin, isId, VIDEO_BUCKET } from "@/lib/videoA/server";

/*
| MERGE ALL SCENES IN ORDER, THEN DELETE THE SCENE CLIPS.
| Only runs when every scene is saved. The scene clips are deleted ONLY after the final video is uploaded and its
| address is saved on the job, so a failure never loses a scene. Earlier finished videos are never touched.
*/

export const runtime = "nodejs";
export const maxDuration = 300; // same limit the scene route already runs under; joining 8 clips needs more than 60s

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const { id } = await ctx.params;
  if (!isId(id)) return NextResponse.json({ error: "Bad job id." }, { status: 400 });
  const db = admin();
  // "retry" re-opens a job left in "merging" by a join that died (the platform stopped it): only on the owner's explicit press.
  const retry = (await request.json().catch(() => ({})))?.retry === true;

  const { data: job } = await db.from("video_a_jobs").select("id,property_id,status,final_video_url,storyboard").eq("id", id).maybeSingle();
  if (!job) return NextResponse.json({ error: "Job not found." }, { status: 404 });
  if (job.status === "completed") return NextResponse.json({ ok: true, url: job.final_video_url, already: true });

  const { data: rows } = await db.from("video_a_scenes").select("id,n,spec,status,clip_path").eq("job_id", id).order("n");
  const scenes = rows ?? [];
  const missing = scenes.filter((s) => s.status !== "completed" || !s.clip_path).map((s) => s.n);
  if (scenes.length === 0 || missing.length) return NextResponse.json({ error: `Scene ${missing.join(", ")} not finished yet.` }, { status: 409 });

  // Voiceover scenes need their voice file before joining.
  const needVoice = scenes.filter((s) => { const sp = s.spec as SceneSpec; return sp.voiceover && sp.line && sp.avatar !== "none"; });
  const { data: voiceFiles } = needVoice.length ? await db.storage.from(VIDEO_BUCKET).list(`video-a/${id}`, { limit: 100 }) : { data: [] };
  const haveVoice = new Set((voiceFiles ?? []).map((f) => f.name));
  const noVoice = needVoice.filter((s) => !haveVoice.has(`voice-${s.n}.mp3`)).map((s) => s.n);
  if (noVoice.length) return NextResponse.json({ error: `Make your voice for scene ${noVoice.join(", ")} first.` }, { status: 409 });

  // Only one merge at a time for this job.
  const claim = await db.from("video_a_jobs").update({ status: "merging", error_message: null }).eq("id", id).in("status", retry ? ["draft", "generating", "ready_to_merge", "failed", "merging"] : ["draft", "generating", "ready_to_merge", "failed"]).select("id");
  if (!claim.data?.length) return NextResponse.json({ error: "This video is already being joined. If it has been more than a few minutes, press Try joining again." }, { status: 409 });

  const dir = await mkdtemp(join(tmpdir(), "videoA-"));
  try {
    const clips: MergeClip[] = [];
    const voiceFilesToDelete: string[] = [];
    for (const s of scenes) {
      const dl = await db.storage.from(VIDEO_BUCKET).download(s.clip_path as string);
      if (!dl.data) throw new Error(`Scene ${s.n}: the saved clip could not be read.`);
      const file = join(dir, `scene-${s.n}.mp4`);
      await writeFile(file, Buffer.from(await dl.data.arrayBuffer()));
      const plan = planScene(s.spec as SceneSpec);
      const clip: MergeClip = { path: file, seconds: plan.duration, hasAudio: plan.audio };
      if (needVoice.some((v) => v.id === s.id)) {
        const vp = `video-a/${id}/voice-${s.n}.mp3`;
        const v = await db.storage.from(VIDEO_BUCKET).download(vp);
        if (!v.data) throw new Error(`Scene ${s.n}: the saved voice could not be read.`);
        const vf = join(dir, `voice-${s.n}.mp3`);
        await writeFile(vf, Buffer.from(await v.data.arrayBuffer()));
        clip.voicePath = vf;
        clip.voiceSeconds = await audioSeconds(vf);
        clip.voiceTempo = cleanVoice((s.spec as { voice?: unknown }).voice).speed;
        voiceFilesToDelete.push(vp);
      }
      clips.push(clip);
    }
    const out = join(dir, "final.mp4");
    await mergeClips(clips, out, 200_000);
    const finalPath = `video-a/${id}/final.mp4`;
    const up = await db.storage.from(VIDEO_BUCKET).upload(finalPath, await readFile(out), { contentType: "video/mp4", upsert: true });
    if (up.error) throw new Error(`Could not save the final video: ${up.error.message}`);
    const url = db.storage.from(VIDEO_BUCKET).getPublicUrl(finalPath).data?.publicUrl;
    const done = await db.from("video_a_jobs").update({ status: "completed", final_video_url: url, completed_at: new Date().toISOString(), error_message: null }).eq("id", id);
    if (done.error) throw new Error(`Could not save the result: ${done.error.message}`);

    // The final video is safe: now delete the scene clips.
    await db.storage.from(VIDEO_BUCKET).remove([...scenes.map((s) => s.clip_path as string), ...voiceFilesToDelete]);
    await db.from("video_a_scenes").update({ status: "merged", clip_path: null, updated_at: new Date().toISOString() }).eq("job_id", id);
    // Show it in the listing's Video / Share tabs like every other finished video.
    await db.from("ai_video_projects").insert({ property_id: job.property_id, status: "completed", clip_count: scenes.length, final_video_url: url, completed_at: new Date().toISOString(), error_message: null });
    return NextResponse.json({ ok: true, url });
  } catch (error) {
    console.error("VIDEO A MERGE ERROR:", error);
    const message = error instanceof Error ? error.message : "Could not join the scenes.";
    await db.from("video_a_jobs").update({ status: error instanceof MergeTimeoutError ? "ready_to_merge" : "failed", error_message: message.slice(0, 500) }).eq("id", id);
    return NextResponse.json({ error: message }, { status: 500 });
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
