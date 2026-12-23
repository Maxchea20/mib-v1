import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { runwayCall, VOICE_NAME } from "@/lib/videoA/provider";
import { admin, PRESENTER_BUCKET } from "@/lib/videoA/server";

/*
| YOUR VOICE. You upload one recording of yourself speaking; Runway's Voices API learns it ("clone from audio").
| The voice lives at Runway, named "MIB presenter". Nothing is stored in our tables: we look it up by name.
| The recording is kept in the PRIVATE presenter bucket so it can be re-used and deleted.
*/

export const runtime = "nodejs";
export const maxDuration = 60;

type RVoice = { id: string; name?: string; status?: string };
const bad = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

async function findVoice(): Promise<RVoice | null> {
  const list = await runwayCall<{ data?: RVoice[] }>("GET", "/voices");
  return (list.data ?? []).find((v) => v.name === VOICE_NAME) ?? null;
}

export async function GET() {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  try {
    const v = await findVoice();
    if (!v) return NextResponse.json({ ok: true, voice: null });
    const detail = await runwayCall<RVoice>("GET", `/voices/${v.id}`).catch(() => v);
    return NextResponse.json({ ok: true, voice: { id: v.id, status: detail.status ?? v.status ?? "UNKNOWN" } });
  } catch (e) {
    return bad(e instanceof Error ? e.message : "Could not read your voice.", 502);
  }
}

export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return bad("Choose your recording.");
  if (file.size < 50_000) return bad("That recording is too short. Record at least 30 seconds.");
  if (file.size > 25 * 1024 * 1024) return bad("The recording is over 25 MB.");
  try {
    if (await findVoice()) return bad("You already have a voice. Delete it first to make a new one.", 409);
    const db = admin();
    const ext = (file.name.split(".").pop() || "m4a").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "m4a";
    const path = `voice-sample-${Date.now()}.${ext}`;
    const up = await db.storage.from(PRESENTER_BUCKET).upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type || "audio/mp4", upsert: false });
    if (up.error) return bad(`Could not save the recording: ${up.error.message}`, 500);
    const signed = await db.storage.from(PRESENTER_BUCKET).createSignedUrl(path, 24 * 3600);
    if (!signed.data?.signedUrl) return bad("Could not prepare the recording.", 500);
    const created = await runwayCall<RVoice>("POST", "/voices", { name: VOICE_NAME, from: { type: "audio", audio: signed.data.signedUrl } });
    return NextResponse.json({ ok: true, voice: { id: created.id, status: created.status ?? "PROCESSING" } });
  } catch (e) {
    return bad(e instanceof Error ? e.message : "Could not create your voice.", 502);
  }
}

export async function DELETE() {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  try {
    const v = await findVoice();
    if (v) await runwayCall("DELETE", `/voices/${v.id}`);
    const db = admin();
    const { data } = await db.storage.from(PRESENTER_BUCKET).list("", { limit: 100 });
    const samples = (data ?? []).filter((f) => f.name.startsWith("voice-sample-")).map((f) => f.name);
    if (samples.length) await db.storage.from(PRESENTER_BUCKET).remove(samples);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return bad(e instanceof Error ? e.message : "Could not delete your voice.", 502);
  }
}
