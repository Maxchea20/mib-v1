import OpenAI from "openai";
import sharp from "sharp";
import { NextResponse } from "next/server";
import { createClient as createAdmin } from "@supabase/supabase-js";
import { requireUser } from "@/lib/apiAuth";
import { createClient } from "@/lib/supabase/server";
import { mediumUrlFor, thumbUrlFor } from "@/lib/photoSize";
import { orderedPhotoUrls, placeOf, type ShareListing } from "@/lib/shareKit";
import { MAX_POSTER_PHOTOS, PALETTES, chooseDesign, factItems } from "@/lib/posterDesign";
import { renderPoster } from "@/lib/posterRender";

/*
|--------------------------------------------------------------------------
| AI PROPERTY POSTER
|--------------------------------------------------------------------------
|
| The AI LOOKS at the listing's real photos and CHOOSES: a palette, a layout, a short headline and which
| photos to show. It never draws the photos or the words. The server then places the real photos (cropped,
| not repainted) and the exact facts from the database, in the website's own fonts, with the brand footer.
| If the AI step fails, a safe default design (cover photo first) is used, so a poster is always made.
|
*/

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const admin = () =>
  createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const bad = (error: string, status = 400) => NextResponse.json({ success: false, error }, { status });

async function get(url: string | null): Promise<Buffer | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

const INSTRUCTIONS = `You are an art director choosing how a property poster looks. You do NOT draw anything: you only choose from the options below, looking at the listing's real photos.

Return ONLY a JSON object with these keys:
- palette: one of ${PALETTES.map((p) => `"${p.name}"`).join(", ")} (midnight = dark navy and gold, ivory = light and green, charcoal = dark and copper, forest = deep green and gold). Pick what suits the property and its photos.
- layout: "hero" (one big photo, then a row of 3) or "mosaic" (a big photo with 2 beside it and 2 below).
- headline: a short title of 2 to 6 words. Use ONLY facts from the listing data (type of property, place, features really listed). No prices, no numbers you were not given, no claims such as "luxury", "best", "prime" or "gated" unless the listing data says so.
- hero: the number of the single best photo to lead with (the most attractive, true to the property).
- support: a list of photo numbers (up to 4) that show different parts of the property. Skip photos that are dark, blurry, show people, number plates, documents or screens.

Photos are numbered from 0 in the order they are shown. Use only those numbers.`;

export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  try {
    const body = await request.json().catch(() => ({}));
    const id = Number(body?.listing?.id ?? body?.id);
    if (!Number.isSafeInteger(id) || id <= 0) return bad("Listing ID is required.");

    // The facts come from the database, not from what the browser sent.
    const supabase = await createClient();
    const { data: row } = await supabase.from("properties").select("*, property_photos(photo_type, image_url)").eq("id", id).maybeSingle();
    if (!row) return bad("Listing not found.", 404);
    const { property_photos, ...listing } = row as ShareListing & { furnishing?: string | null; property_photos?: { photo_type: string | null; image_url: string | null }[] };

    const urls = orderedPhotoUrls(listing.category, property_photos).slice(0, MAX_POSTER_PHOTOS);
    if (urls.length === 0) return bad("This listing has no usable property photos.");

    // Small copies for choosing; mid-size copies for the poster itself (the original when a copy is missing).
    const downloaded = await Promise.all(
      urls.map(async (u) => ({
        thumb: (await get(thumbUrlFor(u))) ?? (await get(u)),
        medium: (await get(mediumUrlFor(u))) ?? (await get(u)),
      }))
    );
    const usable = downloaded.filter((d): d is { thumb: Buffer; medium: Buffer } => Boolean(d.thumb && d.medium));
    if (usable.length === 0) return bad("Unable to download any property photos.", 500);

    // 1) The AI looks at the photos and chooses. Any failure falls back to the default design.
    let answer: unknown = null;
    if (process.env.OPENAI_API_KEY && usable.length > 1) {
      try {
        const small = await Promise.all(usable.map((d) => sharp(d.thumb!, { failOn: "none" }).rotate().resize({ width: 512, height: 512, fit: "inside" }).jpeg({ quality: 65 }).toBuffer()));
        const data = { title: listing.title, category: listing.category, purpose: listing.purpose, type: listing.property_sub_type ?? listing.property_type ?? listing.land_type, place: placeOf(listing), facts: factItems(listing) };
        const content = [
          { type: "input_text" as const, text: `Listing data (json):\n${JSON.stringify(data)}\n\nThe ${small.length} photos follow, numbered 0 to ${small.length - 1} in order. Return the JSON object.` },
          ...small.map((b) => ({ type: "input_image" as const, image_url: `data:image/jpeg;base64,${b.toString("base64")}`, detail: "low" as const })),
        ];
        const ai = await new OpenAI({ apiKey: process.env.OPENAI_API_KEY }).responses.create(
          { model: "gpt-5-mini", instructions: INSTRUCTIONS, input: [{ role: "user", content }], text: { format: { type: "json_object" } } },
          { timeout: 40_000 }
        );
        answer = JSON.parse(ai.output_text || "{}");
      } catch (e) {
        console.error("AI POSTER: the design choice failed, using the default design:", e instanceof Error ? e.message : e);
      }
    }
    const design = chooseDesign(answer, usable.length, 0);

    // 2) The real photos and exact words are drawn by us.
    const jpg = await renderPoster({ listing, design, photos: usable.map((d) => d.medium) });

    const fileName = `property-${id}/ai-poster-${Date.now()}.jpg`;
    const storage = admin();
    const { error: uploadError } = await storage.storage.from("ai-designs").upload(fileName, jpg, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
    if (uploadError) return bad(`Failed to save AI poster to Supabase Storage: ${uploadError.message}`, 500);
    const imageUrl = storage.storage.from("ai-designs").getPublicUrl(fileName).data?.publicUrl;
    if (!imageUrl) return bad("AI poster was uploaded but no public URL was generated.", 500);

    const { data: designRow, error: dbError } = await storage.from("ai_designs").insert({ property_id: id, design_type: "property_poster", image_url: imageUrl }).select().single();
    if (dbError) {
      await storage.storage.from("ai-designs").remove([fileName]);
      return bad(`Poster uploaded but database record failed: ${dbError.message}`, 500);
    }
    return NextResponse.json({ success: true, image: imageUrl, design: designRow, used: { palette: design.palette.name, layout: design.layout, ai: answer !== null } });
  } catch (error) {
    console.error("AI PROPERTY POSTER ERROR:", error);
    return bad(error instanceof Error ? error.message : "Failed to generate AI property poster.", 500);
  }
}
