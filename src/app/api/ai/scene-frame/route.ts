import OpenAI, { toFile } from "openai";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireUser } from "@/lib/apiAuth";
import { PRESENTER_JPG_BASE64 } from "@/lib/presenter.generated";
import { POSTER_SIZE } from "@/lib/hookPoster";
import { framePrompt } from "@/lib/sceneVideo";
import { parsePhotoUrl } from "@/lib/photoSize";

/*
| "PUT ME ON SITE": one picture of the presenter standing at the real property, made from the presenter
| photo and the listing photo. This picture (not the plain photo) becomes the first frame of the video, so
| the presenter is part of the scene and not pasted over it. Costs one image, no video credits.
*/

export const maxDuration = 300;

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

function isOwnPhoto(url: string) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return !!base && url.startsWith(`${base}/storage/`);
}

export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  try {
    const body = await request.json();
    const photoUrl = String(body?.photoUrl ?? "");
    const avatar = ["left", "right", "center"].includes(String(body?.avatar)) ? String(body.avatar) : "center";
    const listingId = Number(body?.listingId);
    if (!isOwnPhoto(photoUrl)) return NextResponse.json({ success: false, error: "Use one of the listing's own photos." }, { status: 400 });

    const p = parsePhotoUrl(photoUrl);
    let res = p ? await fetch(`${p.base}${p.verticalPath}`).catch(() => null) : null;
    if (!res?.ok) res = await fetch(photoUrl);
    if (!res.ok) return NextResponse.json({ success: false, error: "Could not load the photo." }, { status: 500 });
    const photo = Buffer.from(await res.arrayBuffer());

    const response = await openai.images.edit({
      model: "gpt-image-2",
      image: [
        await toFile(Buffer.from(PRESENTER_JPG_BASE64, "base64"), "presenter.jpg", { type: "image/jpeg" }),
        await toFile(photo, "property.jpg", { type: "image/jpeg" }),
      ],
      prompt: framePrompt({ n: 0, seconds: 0, kind: "avatar", photo: 1, avatar: avatar as "left" | "right" | "center", cue: "", line: "x", onScreen: "" }, String(body?.photoLabel ?? "").slice(0, 30)),
      size: POSTER_SIZE as "1024x1024",
      quality: "medium",
    });
    const b64 = response.data?.[0]?.b64_json;
    if (!b64) return NextResponse.json({ success: false, error: "The picture was not made. Try again." }, { status: 500 });

    const path = `frame/${Number.isSafeInteger(listingId) && listingId > 0 ? listingId : "topic"}-${Date.now()}.png`;
    const { error: uploadError } = await supabaseAdmin.storage.from("ai-designs").upload(path, Buffer.from(b64, "base64"), { contentType: "image/png", upsert: false });
    if (uploadError) return NextResponse.json({ success: false, error: `Could not save the picture: ${uploadError.message}` }, { status: 500 });
    return NextResponse.json({ success: true, url: supabaseAdmin.storage.from("ai-designs").getPublicUrl(path).data?.publicUrl });
  } catch (error) {
    console.error("SCENE FRAME ERROR:", error);
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Could not make the picture." }, { status: 500 });
  }
}
