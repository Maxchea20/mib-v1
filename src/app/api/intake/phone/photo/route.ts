import { NextResponse } from "next/server";
import { createClient as createAdmin } from "@supabase/supabase-js";
import sharp from "sharp";
import { requireUser } from "@/lib/apiAuth";
import { createClient } from "@/lib/supabase/server";
import { BUCKET, CACHE_SECONDS } from "@/lib/photoSize";
import { photoSlot } from "@/lib/intakeParse/parse.mjs";

/*
| LIST FROM MY PHONE, step 2: one photo at a time (so each request stays small and fast).
| The first photo becomes the listing's cover; the others are "Photo 2", "Photo 3"...
| Saved as main, medium and small copies, like every other photo in MIB.
*/

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const bad = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
const SIZES = { main: [1600, 82], medium: [1200, 80], thumb: [480, 78] } as const;

const resized = (buf: Buffer, [max, quality]: readonly [number, number]) =>
  sharp(buf, { failOn: "none" }).rotate().resize({ width: max, height: max, fit: "inside", withoutEnlargement: true }).jpeg({ quality, mozjpeg: true, progressive: true }).toBuffer();

export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return bad("The photo could not be read.");
  }
  const propertyId = Number(form.get("propertyId"));
  const index = Number(form.get("index"));
  const file = form.get("file");
  if (!Number.isSafeInteger(propertyId) || propertyId <= 0) return bad("Missing listing.");
  if (!Number.isSafeInteger(index) || index < 0 || index > 60) return bad("Bad photo number.");
  if (!(file instanceof File) || file.size === 0) return bad("No photo was sent.");
  if (file.size > 12_000_000) return bad("That photo is too big.");

  const supabase = await createClient();
  const { data: property } = await supabase.from("properties").select("id, category").eq("id", propertyId).maybeSingle();
  if (!property) return bad("Listing not found.", 404);

  const { type, file: name } = photoSlot(index, property.category);
  try {
    const input = Buffer.from(await file.arrayBuffer());
    const [main, medium, thumb] = await Promise.all([resized(input, SIZES.main), resized(input, SIZES.medium), resized(input, SIZES.thumb)]);
    const admin = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    const up = (path: string, buf: Buffer) => admin.storage.from(BUCKET).upload(path, buf, { upsert: true, contentType: "image/jpeg", cacheControl: CACHE_SECONDS });
    const results = await Promise.all([up(`${propertyId}/${name}`, main), up(`${propertyId}/medium/${name}`, medium), up(`${propertyId}/thumb/${name}`, thumb)]);
    const failed = results.find((r) => r.error);
    if (failed?.error) return bad(failed.error.message, 500);
    const { data: pub } = admin.storage.from(BUCKET).getPublicUrl(`${propertyId}/${name}`);
    const { error } = await supabase
      .from("property_photos")
      .upsert({ property_id: propertyId, photo_type: type, image_url: `${pub.publicUrl}?t=${Date.now()}`, file_name: name }, { onConflict: "property_id,photo_type" });
    if (error) return bad(error.message, 500);
  } catch (e) {
    return bad(e instanceof Error ? e.message : "The photo could not be saved.", 500);
  }
  return NextResponse.json({ ok: true, type });
}
