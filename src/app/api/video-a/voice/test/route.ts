import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { AVATAR_NAME, runwayCall, VOICE_NAME } from "@/lib/videoA/provider";
import { admin, PRESENTER_BUCKET } from "@/lib/videoA/server";
import { cleanVoice, styledLine } from "@/lib/videoA/voiceStyle";

/*
| TRY MY VOICE. Makes one short talking video from your first presenter photo, speaking a line in YOUR cloned voice
| (Runway talking avatar with your custom voice). It costs Runway credits, so it only runs when you press the button.
|   POST {action:"avatar"}            create (or find) the avatar from your photo with your voice
|   GET  ?avatar=ID                   avatar status
|   POST {action:"video",avatarId,text}  start the talking video
|   GET  ?task=ID                     video status and link
*/

export const runtime = "nodejs";
export const maxDuration = 60;

const bad = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
type Avatar = { id: string; name?: string; status?: string; failure?: string };

export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const body = await request.json().catch(() => ({}));
  try {
    if (body?.action === "avatar") {
      const voices = await runwayCall<{ data?: { id: string; name?: string }[] }>("GET", "/voices");
      const voice = (voices.data ?? []).find((v) => v.name === VOICE_NAME);
      if (!voice) return bad("Create your voice first.");
      const list = await runwayCall<{ data?: Avatar[] }>("GET", "/avatars");
      const have = (list.data ?? []).find((a) => a.name === AVATAR_NAME);
      if (have) return NextResponse.json({ ok: true, avatar: { id: have.id, status: have.status ?? "READY" } });
      const db = admin();
      const { data } = await db.from("presenter_profile").select("photo_paths").eq("id", 1).maybeSingle();
      const first = Array.isArray(data?.photo_paths) ? (data.photo_paths[0] as string | undefined) : undefined;
      if (!first) return bad("Add at least one presenter photo first.");
      const signed = await db.storage.from(PRESENTER_BUCKET).createSignedUrl(first, 3600);
      if (!signed.data?.signedUrl) return bad("Could not read your presenter photo.", 500);
      const created = await runwayCall<Avatar>("POST", "/avatars", {
        name: AVATAR_NAME,
        referenceImage: signed.data.signedUrl,
        personality: "Max Chea, a friendly, professional real estate negotiator in Ipoh, Perak, Malaysia. Speaks clearly and honestly.",
        voice: { type: "custom", id: voice.id },
      });
      return NextResponse.json({ ok: true, avatar: { id: created.id, status: created.status ?? "PROCESSING" } });
    }
    if (body?.action === "sample") {
      // VOICE LAB: one line in the owner's cloned voice with the chosen model and style. The browser plays the result.
      const text = String(body?.text ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
      if (!text) return bad("Type a line to hear.");
      const settings = cleanVoice(body?.settings);
      const voices = await runwayCall<{ data?: { id: string; name?: string }[] }>("GET", "/voices");
      const voice = (voices.data ?? []).find((v) => v.name === VOICE_NAME);
      if (!voice) return bad("Create your voice first.");
      const task = await runwayCall<{ id: string }>("POST", "/text_to_speech", { model: settings.model, promptText: styledLine(text, settings), voice: { type: "custom", id: voice.id } });
      return NextResponse.json({ ok: true, taskId: task.id });
    }
    if (body?.action === "video") {
      const text = String(body?.text ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
      const avatarId = String(body?.avatarId ?? "");
      if (!text || !/^[0-9a-f-]{36}$/i.test(avatarId)) return bad("Missing avatar or text.");
      const task = await runwayCall<{ id: string }>("POST", "/avatar_videos", { model: "gwm1_avatars", avatar: { type: "custom", avatarId }, speech: { type: "text", text } });
      return NextResponse.json({ ok: true, taskId: task.id });
    }
    return bad("Unknown action.");
  } catch (e) {
    return bad(e instanceof Error ? e.message : "Runway refused the request.", 502);
  }
}

export async function GET(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const url = new URL(request.url);
  const avatar = url.searchParams.get("avatar") ?? "";
  const task = url.searchParams.get("task") ?? "";
  try {
    if (/^[0-9a-f-]{36}$/i.test(avatar)) {
      const a = await runwayCall<Avatar>("GET", `/avatars/${avatar}`);
      return NextResponse.json({ ok: true, status: a.status ?? "UNKNOWN", error: a.failure ?? null });
    }
    if (/^[A-Za-z0-9_-]{6,80}$/.test(task)) {
      const t = await runwayCall<{ status: string; output?: string[]; failure?: string }>("GET", `/tasks/${task}`);
      if (t.status === "SUCCEEDED") return NextResponse.json({ ok: true, status: "done", url: t.output?.[0] ?? null });
      if (t.status === "FAILED" || t.status === "CANCELLED") return NextResponse.json({ ok: true, status: "failed", error: String(t.failure ?? "Runway could not make the video.").slice(0, 250) });
      return NextResponse.json({ ok: true, status: "working" });
    }
    return bad("Missing id.");
  } catch (e) {
    return bad(e instanceof Error ? e.message : "Could not check Runway.", 502);
  }
}
