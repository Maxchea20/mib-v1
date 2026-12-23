import sharp from "sharp";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { admin, MAX_PRESENTER_PHOTOS, PRESENTER_BUCKET } from "@/lib/videoA/server";

/*
| PERMANENT PRESENTER IDENTITY: your own reference photos, kept in the PRIVATE "presenter" bucket.
| Only a logged-in user can list them (short-lived signed links), and the server alone reads them for video generation.
*/

export const runtime = "nodejs";
export const maxDuration = 60;

const bad = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

async function paths(db: ReturnType<typeof admin>): Promise<string[]> {
  const { data } = await db.from("presenter_profile").select("photo_paths").eq("id", 1).maybeSingle();
  return Array.isArray(data?.photo_paths) ? (data.photo_paths as string[]) : [];
}

export async function GET() {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const db = admin();
  const list = await paths(db);
  const photos = await Promise.all(list.map(async (path) => ({ path, url: (await db.storage.from(PRESENTER_BUCKET).createSignedUrl(path, 3600)).data?.signedUrl ?? null })));
  return NextResponse.json({ ok: true, photos, max: MAX_PRESENTER_PHOTOS });
}

export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const db = admin();
  const list = await paths(db);
  if (list.length >= MAX_PRESENTER_PHOTOS) return bad(`You can keep ${MAX_PRESENTER_PHOTOS} photos. Delete one first.`);

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return bad("Choose a photo.");
  if (file.size > 12 * 1024 * 1024) return bad("The photo is over 12 MB.");
  let jpg: Buffer;
  try {
    jpg = await sharp(Buffer.from(await file.arrayBuffer())).rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 92 }).toBuffer();
  } catch {
    return bad("That file is not a usable photo.");
  }
  const path = `ref-${Date.now()}.jpg`;
  const up = await db.storage.from(PRESENTER_BUCKET).upload(path, jpg, { contentType: "image/jpeg", upsert: false });
  if (up.error) return bad(`Could not save the photo: ${up.error.message}`, 500);
  const { error } = await db.from("presenter_profile").upsert({ id: 1, photo_paths: [...list, path], updated_at: new Date().toISOString() });
  if (error) return bad(`Could not save the profile: ${error.message}`, 500);
  return NextResponse.json({ ok: true, path });
}

export async function DELETE(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const path = new URL(request.url).searchParams.get("path") ?? "";
  const db = admin();
  const list = await paths(db);
  if (!list.includes(path)) return bad("Photo not found.", 404);
  await db.from("presenter_profile").upsert({ id: 1, photo_paths: list.filter((p) => p !== path), updated_at: new Date().toISOString() });
  await db.storage.from(PRESENTER_BUCKET).remove([path]);
  return NextResponse.json({ ok: true });
}
