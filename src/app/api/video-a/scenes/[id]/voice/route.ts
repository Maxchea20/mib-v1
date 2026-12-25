import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { runwayCall, VOICE_NAME } from "@/lib/videoA/provider";
import { admin, isId, VIDEO_BUCKET } from "@/lib/videoA/server";
import { cleanVoice, styledLine } from "@/lib/videoA/voiceStyle";

/*
| MAKE MY VOICE FOR ONE SCENE. Turns the scene's spoken line into speech in the owner's cloned voice
| (Runway text to speech with the custom voice made on the Video studio page) and saves it next to the scene clips:
|   ai-videos/video-a/<job>/voice-<n>.mp3
| The merge lays these files over the video, then deletes them with the scene clips. Costs a few Runway credits.
*/

export const runtime = "nodejs";
export const maxDuration = 120;

const bad = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const voicePath = (jobId: string, n: number) => `video-a/${jobId}/voice-${n}.mp3`;

export async function POST(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const { id } = await ctx.params;
  if (!isId(id)) return bad("Bad scene id.");
  const db = admin();
  const { data: scene } = await db.from("video_a_scenes").select("id,job_id,n,spec").eq("id", id).maybeSingle();
  if (!scene) return bad("Scene not found.", 404);
  const spec = scene.spec as { line?: string; avatar?: string; voiceover?: boolean; voice?: unknown };
  const settings = cleanVoice(spec.voice);
  const line = String(spec.line ?? "").replace(/\s+/g, " ").trim();
  if (!spec.voiceover || !line || spec.avatar === "none") return bad("This scene has no line to speak in your voice.");

  try {
    const voices = await runwayCall<{ data?: { id: string; name?: string }[] }>("GET", "/voices");
    const voice = (voices.data ?? []).find((v) => v.name === VOICE_NAME);
    if (!voice) return bad("Your voice is not set up yet. Upload your recording under Your voice first.");
    const task = await runwayCall<{ id: string }>("POST", "/text_to_speech", { model: settings.model, promptText: styledLine(line, settings), voice: { type: "custom", id: voice.id } });
    let url: string | null = null;
    for (let i = 0; i < 40 && !url; i++) {
      await sleep(3000);
      const t = await runwayCall<{ status: string; output?: string[]; failure?: string }>("GET", `/tasks/${task.id}`);
      if (t.status === "SUCCEEDED") url = t.output?.[0] ?? null;
      else if (t.status === "FAILED" || t.status === "CANCELLED") return bad(`Runway could not make the voice: ${String(t.failure ?? "unknown").slice(0, 200)}`, 502);
    }
    if (!url) return bad("The voice is taking too long. Press the button again.", 504);
    const res = await fetch(url);
    if (!res.ok) return bad("Could not download the voice.", 502);
    const up = await db.storage.from(VIDEO_BUCKET).upload(voicePath(scene.job_id, scene.n), Buffer.from(await res.arrayBuffer()), { contentType: "audio/mpeg", upsert: true });
    if (up.error) return bad(`Could not save the voice: ${up.error.message}`, 500);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("VIDEO A VOICE ERROR:", e);
    return bad(e instanceof Error ? e.message : "Could not make the voice.", 502);
  }
}
