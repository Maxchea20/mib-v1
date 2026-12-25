import { NextResponse } from "next/server";
import { createClient as createAdmin } from "@supabase/supabase-js";
import sharp from "sharp";
import { requireUser } from "@/lib/apiAuth";
import { createClient } from "@/lib/supabase/server";
import { verticalUrlFor } from "@/lib/photoSize";
import { clipBody, clipPrompt, creditsFor, isModel, isMove, isStrength, snapSeconds } from "@/lib/walkthrough/models";
import { pollClip, startClip } from "@/lib/walkthrough/runway";

/*
| WALKTHROUGH, ONE CLIP.
|   POST  starts one Runway clip from one of THIS listing's photos (the photo is looked up by id, never taken
|         as a web address from the browser) and returns the task id and the credits it will cost.
|   GET   checks that task; when Runway has finished, the clip is saved in MIB storage and its address is returned.
| Your Runway tier runs one clip at a time per model, so the screen asks for them one after another.
*/

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BUCKET = "ai-videos";
const admin = () => createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const bad = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);
const clipPath = (propertyId: number, batch: string, n: number) => `property-${propertyId}/walkthrough/${batch}/clip-${n}.mp4`;

async function download(url: string): Promise<Buffer> {
  const allowed = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).host;
  if (new URL(url).host !== allowed) throw new Error("A photo is not stored in MIB storage.");
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Could not load the photo (${res.status}).`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > 20 * 1024 * 1024) throw new Error("The photo is too large (over 20 MB).");
  return buf;
}

export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("Invalid request."); }

  const propertyId = Number(body.propertyId);
  const photoId = Number(body.photoId);
  if (!Number.isSafeInteger(propertyId) || propertyId <= 0 || !Number.isSafeInteger(photoId) || photoId <= 0) return bad("Missing listing or photo.");
  if (!isModel(body.model)) return bad("Choose one of the listed models.");
  if (!isMove(body.move)) return bad("Choose a camera move.");
  const strength = isStrength(body.strength) ? body.strength : "normal";
  const seconds = snapSeconds(body.model, Number(body.seconds));

  const supabase = await createClient();
  const { data: photo } = await supabase.from("property_photos").select("id,image_url").eq("id", photoId).eq("property_id", propertyId).single();
  if (!photo?.image_url) return bad("That photo was not found for this listing.", 404);

  try {
    // the vertical copy when the listing has one, otherwise the photo itself, cropped to fill 9:16
    const vertical = verticalUrlFor(photo.image_url as string);
    let source: Buffer | null = null;
    if (vertical) { try { source = await download(vertical); } catch { /* no vertical copy yet */ } }
    source ??= await download(photo.image_url as string);
    const jpeg = await sharp(source, { failOn: "none" }).rotate().resize(720, 1280, { fit: "cover", position: "centre" }).jpeg({ quality: 88 }).toBuffer();
    const taskId = await startClip(clipBody(body.model, `data:image/jpeg;base64,${jpeg.toString("base64")}`, clipPrompt(body.move, strength), seconds));
    return NextResponse.json({ ok: true, taskId, seconds, credits: creditsFor(body.model, seconds) });
  } catch (e) {
    return bad(e instanceof Error ? e.message : "Could not start the clip.", 502);
  }
}

export async function GET(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const q = new URL(request.url).searchParams;
  const taskId = q.get("taskId");
  const batch = q.get("batch");
  const propertyId = Number(q.get("propertyId"));
  const n = Number(q.get("n"));
  if (!isUuid(taskId) || !isUuid(batch) || !Number.isSafeInteger(propertyId) || propertyId <= 0 || !Number.isInteger(n) || n < 1 || n > 12) return bad("Invalid request.");

  const supabase = await createClient();
  const { data: listing } = await supabase.from("properties").select("id").eq("id", propertyId).single();
  if (!listing) return bad("Listing not found.", 404);

  try {
    const r = await pollClip(taskId);
    if (r.status !== "done") return NextResponse.json({ status: r.status, error: r.error, progress: r.progress });
    const res = await fetch(r.clipUrl!, { signal: AbortSignal.timeout(40_000) });
    if (!res.ok) throw new Error(`Could not fetch the finished clip (${res.status}).`);
    const clip = Buffer.from(await res.arrayBuffer());
    const db = admin();
    const path = clipPath(propertyId, batch, n);
    const up = await db.storage.from(BUCKET).upload(path, clip, { contentType: "video/mp4", upsert: true });
    if (up.error) throw new Error(`Could not save the clip: ${up.error.message}`);
    const { data: pub } = db.storage.from(BUCKET).getPublicUrl(path);
    return NextResponse.json({ status: "done", url: `${pub.publicUrl}?v=${Date.now()}` });
  } catch (e) {
    return bad(e instanceof Error ? e.message : "Could not check the clip.", 502);
  }
}
