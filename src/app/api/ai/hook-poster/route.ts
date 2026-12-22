import OpenAI, { toFile } from "openai";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireUser } from "@/lib/apiAuth";
import { TEXT_MODEL } from "@/lib/aiModels";
import { PRESENTER_JPG_BASE64 } from "@/lib/presenter.generated";
import { POSTER_SIZE, buildPrompt, expectedTexts, missingTexts, normalizeInput } from "@/lib/hookPoster";

export const maxDuration = 300;

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

/** Only photos that live in this project's own storage may be fetched. */
function isOwnPhoto(url: string) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return !!base && url.startsWith(`${base}/storage/`);
}

async function download(url: string): Promise<Buffer | null> {
  try {
    const res = await fetch(url);
    return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

/** Reads the poster back and lists the exact texts that did not come out right. Best effort: never fails the poster. */
async function checkText(png: Buffer, expected: string[]): Promise<{ checked: boolean; missing: string[] }> {
  try {
    const res = await openai.responses.create({
      model: TEXT_MODEL,
      input: [
        {
          role: "user",
          content: [
            { type: "input_text", text: "Read every piece of text on this poster and return it as plain text, one line per text. Return only the text you can see, exactly as written, with no comments." },
            { type: "input_image", image_url: `data:image/png;base64,${png.toString("base64")}`, detail: "high" },
          ],
        },
      ],
    });
    return { checked: true, missing: missingTexts(expected, res.output_text || "") };
  } catch {
    return { checked: false, missing: [] };
  }
}

export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  try {
    const body = await request.json();
    const input = normalizeInput({ ...body, hasPhoto: Array.isArray(body?.photoUrls) && body.photoUrls.length > 0 });

    if (!input.headline) {
      return NextResponse.json({ success: false, error: "Type a headline first." }, { status: 400 });
    }

    const listingId = Number.isSafeInteger(Number(body?.listingId)) && Number(body.listingId) > 0 ? Number(body.listingId) : null;

    // Presenter first, then up to 3 property photos.
    const files = [await toFile(Buffer.from(PRESENTER_JPG_BASE64, "base64"), "presenter.jpg", { type: "image/jpeg" })];
    const urls: string[] = (Array.isArray(body?.photoUrls) ? body.photoUrls : []).filter((u: unknown): u is string => typeof u === "string" && isOwnPhoto(u)).slice(0, 3);
    let used = 0;
    for (const url of urls) {
      const buf = await download(url);
      if (buf) {
        files.push(await toFile(buf, `property-photo-${used}.jpg`, { type: "image/jpeg" }));
        used++;
      }
    }
    input.hasPhoto = used > 0;
    if (urls.length > 0 && used === 0) {
      return NextResponse.json({ success: false, error: "Could not load the chosen photo. Try another one." }, { status: 500 });
    }

    const response = await openai.images.edit({
      model: "gpt-image-2",
      image: files,
      prompt: buildPrompt(input),
      size: POSTER_SIZE as "1024x1024",
      quality: "medium",
      background: "opaque",
      output_format: "png",
    });

    const b64 = response.data?.[0]?.b64_json;
    if (!b64) {
      return NextResponse.json({ success: false, error: "The AI finished but did not return a poster." }, { status: 500 });
    }
    const png = Buffer.from(b64, "base64");

    const fileName = `hook/${listingId ?? "topic"}-${Date.now()}.png`;
    const { error: uploadError } = await supabaseAdmin.storage.from("ai-designs").upload(fileName, png, { contentType: "image/png", cacheControl: "31536000", upsert: false });
    if (uploadError) {
      return NextResponse.json({ success: false, error: `Could not save the poster: ${uploadError.message}` }, { status: 500 });
    }
    const imageUrl = supabaseAdmin.storage.from("ai-designs").getPublicUrl(fileName).data?.publicUrl;
    if (!imageUrl) {
      return NextResponse.json({ success: false, error: "The poster was saved but has no link." }, { status: 500 });
    }

    // A poster made for a listing also appears in that listing's AI designs.
    if (listingId) {
      await supabaseAdmin.from("ai_designs").insert({ property_id: listingId, design_type: "hook_poster", image_url: imageUrl });
    }

    const text = await checkText(png, expectedTexts(input));
    return NextResponse.json({ success: true, image: imageUrl, textCheck: text });
  } catch (error) {
    console.error("HOOK POSTER ERROR:", error);
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Failed to make the hook poster." }, { status: 500 });
  }
}
