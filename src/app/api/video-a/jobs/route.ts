import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { parseSheet, type Scene } from "@/lib/director";
import { canMakeScene } from "@/lib/sceneVideo";
import { admin } from "@/lib/videoA/server";
import { cleanVoice } from "@/lib/videoA/voiceStyle";

/*
| VIDEO A PRODUCTION JOBS.
|   POST  creates one job for a listing from the (edited) storyboard, with one saved row per scene.
|   GET   ?propertyId=  lists that listing's jobs with every scene's status, so a refresh loses nothing
|         and earlier finished videos are still there.
*/

export const runtime = "nodejs";

const bad = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const body = await request.json().catch(() => null);
  const propertyId = Number(body?.propertyId);
  if (!Number.isSafeInteger(propertyId) || propertyId <= 0) return bad("Missing listing.");
  const sheet = parseSheet(JSON.stringify(body?.sheet ?? {}));
  const photos: { id: number; label: string }[] = (Array.isArray(body?.photos) ? body.photos : []).map((p: { id?: unknown; label?: unknown }) => ({ id: Number(p?.id), label: String(p?.label ?? "").slice(0, 40) }));
  if (!sheet || sheet.scenes.length < 3 || sheet.scenes.length > 14) return bad("The storyboard is not complete.");

  const db = admin();
  const { data: owned } = await db.from("property_photos").select("id").eq("property_id", propertyId).in("id", photos.map((p) => p.id));
  const ownedIds = new Set((owned ?? []).map((r) => Number(r.id)));
  const scenes: Scene[] = sheet.scenes.map((s, i) => ({ ...s, n: i + 1 }));
  for (const s of scenes) {
    if (!canMakeScene(s)) return bad(`Scene ${s.n} cannot be made as a video (it needs a photo).`);
    const photo = photos[(s.photo ?? 0) - 1];
    if (!photo || !ownedIds.has(photo.id)) return bad(`Scene ${s.n}: the photo does not belong to this listing.`);
  }

  const { data: job, error } = await db.from("video_a_jobs").insert({ property_id: propertyId, status: "draft", storyboard: { title: sheet.title, scenes } }).select("id").single();
  if (error || !job) return bad(`Could not create the job: ${error?.message ?? "unknown"}`, 500);
  const rows = scenes.map((s) => {
    const photo = photos[(s.photo ?? 1) - 1];
    return { job_id: job.id, n: s.n, spec: { ...s, photoId: photo.id, photoLabel: photo.label, ...(body?.voiceover === true ? { voiceover: true, voice: cleanVoice(body?.voiceSettings) } : {}) } };
  });
  const ins = await db.from("video_a_scenes").insert(rows);
  if (ins.error) {
    await db.from("video_a_jobs").delete().eq("id", job.id);
    return bad(`Could not create the scenes: ${ins.error.message}`, 500);
  }
  return NextResponse.json({ ok: true, jobId: job.id });
}

export async function GET(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const propertyId = Number(new URL(request.url).searchParams.get("propertyId"));
  if (!Number.isSafeInteger(propertyId) || propertyId <= 0) return bad("Missing listing.");
  const db = admin();
  const { data: jobs } = await db.from("video_a_jobs").select("id,status,storyboard,final_video_url,error_message,created_at,completed_at").eq("property_id", propertyId).order("created_at", { ascending: false }).limit(10);
  const ids = (jobs ?? []).map((j) => j.id);
  const { data: scenes } = ids.length ? await db.from("video_a_scenes").select("id,job_id,n,spec,status,stage,frame_url,provider_task_id,clip_path,attempts,error_message").in("job_id", ids).order("n") : { data: [] };
  const clipUrl = (path: string | null) => (path ? db.storage.from("ai-videos").getPublicUrl(path).data?.publicUrl ?? null : null);
  // which scenes already have their voice file (voice-<n>.mp3 next to the clips)
  const voices = new Map<string, Set<string>>();
  for (const j of jobs ?? []) {
    if (j.status === "completed") continue;
    const { data: files } = await db.storage.from("ai-videos").list(`video-a/${j.id}`, { limit: 100 });
    voices.set(j.id, new Set((files ?? []).map((f) => f.name)));
  }
  return NextResponse.json({
    ok: true,
    jobs: (jobs ?? []).map((j) => ({ ...j, scenes: (scenes ?? []).filter((s) => s.job_id === j.id).map((s) => ({ ...s, clip_url: clipUrl(s.clip_path), has_voice: voices.get(j.id)?.has(`voice-${s.n}.mp3`) ?? false })) })),
  });
}
