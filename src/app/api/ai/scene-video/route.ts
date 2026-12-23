import sharp from "sharp";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireUser } from "@/lib/apiAuth";
import { canMakeScene, needsOnSiteFrame, planScene, RATIO, scenePrompt } from "@/lib/sceneVideo";
import { parsePhotoUrl } from "@/lib/photoSize";
import type { Scene } from "@/lib/director";

/*
| ONE SCENE AS A RUNWAY VIDEO.
| POST starts it (the real listing photo is the first frame) and returns the task id.
| GET asks how it is going; when it is done the clip is saved to our storage.
| The Runway key lives only in Vercel (RUNWAYML_API_SECRET, or RUNWAY_API_SECRET / RUNWAY_API_KEY).
*/

export const maxDuration = 120;

const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
const RUNWAY = "https://api.dev.runwayml.com/v1";
// Runway's own SDK calls it RUNWAYML_API_SECRET; accept the other likely names too.
const KEY = () => (process.env.RUNWAYML_API_SECRET || process.env.RUNWAY_API_SECRET || process.env.RUNWAY_API_KEY || process.env.RUNWAY_KEY || "").trim();
const HEADERS = () => ({ Authorization: `Bearer ${KEY()}`, "X-Runway-Version": "2024-11-06", "Content-Type": "application/json" });

function isOwnPhoto(url: string) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return !!base && url.startsWith(`${base}/storage/`);
}

function asScene(x: unknown): Scene | null {
  const s = (x ?? {}) as Record<string, unknown>;
  const scene: Scene = {
    n: Number(s.n) || 1,
    seconds: Math.round(Number(s.seconds) || 0),
    kind: s.kind as Scene["kind"],
    photo: s.photo === null || s.photo === undefined ? null : Number(s.photo),
    avatar: (["none", "left", "right", "center"].includes(String(s.avatar)) ? s.avatar : "none") as Scene["avatar"],
    cue: String(s.cue ?? "").slice(0, 200),
    line: String(s.line ?? "").slice(0, 300),
    onScreen: String(s.onScreen ?? "").slice(0, 60),
  };
  return ["hook", "avatar", "photo", "end"].includes(scene.kind) && scene.seconds <= 12 && canMakeScene(scene) ? scene : null;
}

async function runwayError(res: Response) {
  const text = await res.text().catch(() => "");
  let msg = "";
  try { msg = JSON.parse(text)?.error ?? ""; } catch { /* not JSON */ }
  return `Runway said ${res.status}${msg ? `: ${String(msg).slice(0, 200)}` : ""}`;
}

export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  if (!KEY()) return NextResponse.json({ success: false, error: "The server cannot see a Runway key. Name it RUNWAYML_API_SECRET in Vercel (Production), then redeploy." }, { status: 500 });

  try {
    const body = await request.json();
    const scene = asScene(body?.scene);
    const photoUrl = String(body?.photoUrl ?? "");
    if (!scene) return NextResponse.json({ success: false, error: "This scene cannot be made as a video." }, { status: 400 });
    if (!isOwnPhoto(photoUrl)) return NextResponse.json({ success: false, error: "Use one of the listing's own photos." }, { status: 400 });

    // A talking scene must start from the "on site" picture of the presenter, never from the plain photo.
    const frameUrl = String(body?.frameUrl ?? "");
    if (needsOnSiteFrame(scene) && !isOwnPhoto(frameUrl)) return NextResponse.json({ success: false, error: "Make the on-site picture of you first." }, { status: 400 });

    // Use the photo's vertical copy (from the existing "vertical photos" feature) when there is one.
    const p = parsePhotoUrl(photoUrl);
    let res = needsOnSiteFrame(scene) ? await fetch(frameUrl) : p ? await fetch(`${p.base}${p.verticalPath}`).catch(() => null) : null;
    if (!res?.ok && !needsOnSiteFrame(scene)) res = await fetch(photoUrl);
    if (!res) return NextResponse.json({ success: false, error: "Could not load the picture." }, { status: 500 });
    if (!res.ok) return NextResponse.json({ success: false, error: "Could not load the photo." }, { status: 500 });
    const frame = await sharp(Buffer.from(await res.arrayBuffer())).rotate().resize(720, 1280, { fit: "cover", position: "centre" }).jpeg({ quality: 90 }).toBuffer();

    const plan = planScene(scene);
    const start = await fetch(`${RUNWAY}/image_to_video`, {
      method: "POST",
      headers: HEADERS(),
      body: JSON.stringify({
        model: plan.model,
        promptImage: `data:image/jpeg;base64,${frame.toString("base64")}`,
        promptText: scenePrompt(scene, String(body?.photoLabel ?? "").slice(0, 30)),
        ratio: RATIO,
        duration: plan.duration,
        ...(plan.audio ? { audio: true } : {}),
      }),
    });
    if (!start.ok) return NextResponse.json({ success: false, error: await runwayError(start) }, { status: 502 });
    const task = await start.json();
    return NextResponse.json({ success: true, id: task.id, credits: plan.credits, model: plan.model });
  } catch (error) {
    console.error("SCENE VIDEO START ERROR:", error);
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Could not start the video." }, { status: 500 });
  }
}

export async function GET(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  if (!KEY()) return NextResponse.json({ success: false, error: "The server cannot see a Runway key." }, { status: 500 });

  try {
    const url = new URL(request.url);
    const id = url.searchParams.get("id") ?? "";
    const listingId = Number(url.searchParams.get("listingId"));
    if (!/^[A-Za-z0-9_-]{6,80}$/.test(id)) return NextResponse.json({ success: false, error: "Bad id." }, { status: 400 });

    const res = await fetch(`${RUNWAY}/tasks/${id}`, { headers: HEADERS() });
    if (!res.ok) return NextResponse.json({ success: false, error: await runwayError(res) }, { status: 502 });
    const task = await res.json();
    if (task.status === "FAILED" || task.status === "CANCELLED") {
      return NextResponse.json({ success: true, status: "failed", error: String(task.failure ?? "Runway could not make this scene.").slice(0, 250) });
    }
    if (task.status !== "SUCCEEDED") return NextResponse.json({ success: true, status: "working" });

    const clipUrl = Array.isArray(task.output) ? String(task.output[0] ?? "") : "";
    if (!clipUrl) return NextResponse.json({ success: false, error: "Runway finished but sent no clip." }, { status: 502 });
    const clip = await fetch(clipUrl);
    if (!clip.ok) return NextResponse.json({ success: false, error: "Could not download the clip from Runway." }, { status: 502 });
    const path = `scene/${Number.isSafeInteger(listingId) && listingId > 0 ? listingId : "topic"}/${id}.mp4`;
    const { error: uploadError } = await supabaseAdmin.storage.from("ai-videos").upload(path, Buffer.from(await clip.arrayBuffer()), { contentType: "video/mp4", upsert: true });
    if (uploadError) return NextResponse.json({ success: false, error: `Could not save the clip: ${uploadError.message}` }, { status: 500 });
    return NextResponse.json({ success: true, status: "completed", url: supabaseAdmin.storage.from("ai-videos").getPublicUrl(path).data?.publicUrl });
  } catch (error) {
    console.error("SCENE VIDEO STATUS ERROR:", error);
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Could not check the video." }, { status: 500 });
  }
}
