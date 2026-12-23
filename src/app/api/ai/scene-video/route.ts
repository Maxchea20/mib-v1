import OpenAI, { toFile } from "openai";
import sharp from "sharp";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireUser } from "@/lib/apiAuth";
import { canMakeScene, clipSeconds, estimateUsd, scenePrompt, VIDEO_SIZE } from "@/lib/sceneVideo";
import type { Scene } from "@/lib/director";
import { parsePhotoUrl } from "@/lib/photoSize";

export const maxDuration = 120;

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
const MODEL = process.env.OPENAI_VIDEO_MODEL?.trim() || "sora-2";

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

/** Start one scene. Returns the job id; the page asks again until it is done. */
export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  try {
    const body = await request.json();
    const scene = asScene(body?.scene);
    const photoUrl = String(body?.photoUrl ?? "");
    if (!scene) return NextResponse.json({ success: false, error: "This scene cannot be made as a video." }, { status: 400 });
    if (!isOwnPhoto(photoUrl)) return NextResponse.json({ success: false, error: "Use one of the listing's own photos." }, { status: 400 });

    // Use the photo's vertical copy (made by the existing "vertical photos" feature) when there is one,
    // because it already has the house composed for a tall frame. Otherwise use the original.
    const p = parsePhotoUrl(photoUrl);
    let res = p ? await fetch(`${p.base}${p.verticalPath}`).catch(() => null) : null;
    if (!res?.ok) res = await fetch(photoUrl);
    if (!res.ok) return NextResponse.json({ success: false, error: "Could not load the photo." }, { status: 500 });
    // OpenAI needs the first frame to be exactly the video size.
    const frame = await sharp(Buffer.from(await res.arrayBuffer())).rotate().resize(720, 1280, { fit: "cover", position: "centre" }).jpeg({ quality: 92 }).toBuffer();

    const video = await openai.videos.create({
      model: MODEL,
      prompt: scenePrompt(scene, String(body?.photoLabel ?? "").slice(0, 30)),
      seconds: clipSeconds(scene.seconds),
      size: VIDEO_SIZE,
      input_reference: await toFile(frame, "first-frame.jpg", { type: "image/jpeg" }),
    });
    return NextResponse.json({ success: true, id: video.id, status: video.status, model: MODEL, estimateUsd: estimateUsd(MODEL, scene.seconds) });
  } catch (error) {
    console.error("SCENE VIDEO START ERROR:", error);
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Could not start the video." }, { status: 500 });
  }
}

/** Ask how a scene is going. When it is done, the clip is saved to storage and its link returned. */
export async function GET(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  try {
    const url = new URL(request.url);
    const id = url.searchParams.get("id") ?? "";
    const listingId = Number(url.searchParams.get("listingId"));
    if (!/^[A-Za-z0-9_-]{6,80}$/.test(id)) return NextResponse.json({ success: false, error: "Bad id." }, { status: 400 });

    const video = await openai.videos.retrieve(id);
    if (video.status === "failed") {
      return NextResponse.json({ success: true, status: "failed", error: video.error?.message || "OpenAI could not make this scene." });
    }
    if (video.status !== "completed") {
      return NextResponse.json({ success: true, status: video.status, progress: video.progress ?? null });
    }

    const content = await openai.videos.downloadContent(id);
    const bytes = Buffer.from(await content.arrayBuffer());
    const path = `scene/${Number.isSafeInteger(listingId) && listingId > 0 ? listingId : "topic"}/${id}.mp4`;
    const { error: uploadError } = await supabaseAdmin.storage.from("ai-videos").upload(path, bytes, { contentType: "video/mp4", upsert: true });
    if (uploadError) return NextResponse.json({ success: false, error: `Could not save the clip: ${uploadError.message}` }, { status: 500 });
    const link = supabaseAdmin.storage.from("ai-videos").getPublicUrl(path).data?.publicUrl;
    return NextResponse.json({ success: true, status: "completed", url: link });
  } catch (error) {
    console.error("SCENE VIDEO STATUS ERROR:", error);
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Could not check the video." }, { status: 500 });
  }
}
