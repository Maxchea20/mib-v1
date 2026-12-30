import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { createClient } from "@/lib/supabase/server";
import { BUCKET } from "@/lib/photoSize";
import { saveAll, storageAdmin } from "@/lib/photoStore";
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
    const admin = storageAdmin();
    await saveAll(admin, propertyId, name.replace(/\.jpg$/, ""), ".jpg", input, 0.88);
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
