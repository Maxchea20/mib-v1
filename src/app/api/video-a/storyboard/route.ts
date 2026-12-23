import OpenAI from "openai";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { createClient } from "@/lib/supabase/server";
import { TEXT_MODEL } from "@/lib/aiModels";
import { CONTACT } from "@/lib/hookPoster";
import { LANGS, LENGTHS, MAX_TALK_SECONDS, allowedNumbers, factsFor, maxUnits, parseSheet, validateSheet, type Lang } from "@/lib/director";

/*
| VIDEO A: THE AI DIRECTOR AND SCRIPTWRITER. Reads the listing and the photos you selected (in your order) and
| writes the scene-by-scene storyboard and the script. It saves nothing: you edit it, then create the production.
*/

export const maxDuration = 120;

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const LANG_NAME: Record<Lang, string> = { en: "English", zh: "Simplified Chinese (Mandarin, as spoken in Malaysia)", ms: "Bahasa Malaysia" };

function instructions(lang: Lang, seconds: number, photoCount: number) {
  return `
You are a professional real estate film director and scriptwriter for Max Chea, a property agent in Ipoh, Perak, Malaysia.
Make the storyboard and script for ONE vertical 9:16 property video of about ${seconds} seconds.
Return ONE JSON object only: {"title": string, "scenes": Scene[]}, no other text.

Scene = {"n": number, "seconds": integer, "kind": "avatar"|"photo"|"end", "photo": number, "avatar": "none"|"left"|"right"|"center", "purpose": string, "camera": string, "cue": string, "line": string, "onScreen": string}

HOW TO THINK
- Look at the property category in FACTS and build the sequence for THAT kind of property:
  Residential: exterior, living room, dining, kitchen, bedrooms, bathrooms, facilities, closing.
  Factory or warehouse: exterior, entrance, warehouse floor, ceiling height, loading area, office area, closing.
  Land: location, surrounding roads, the actual land, surroundings, closing.
  Shoplot or commercial: shopfront, frontage, ground floor, upper floors, layout, closing.
  Never force residential scenes (kitchen, bedrooms) onto a factory, land or shop, and only use rooms that exist in the photos.
- Photos available: ${photoCount}, listed in PHOTOS with what each shows. "photo" is the number of the photo behind the scene, 1 to ${photoCount}. Use the photos in a sensible order for a walkthrough, and do not use a photo twice unless there are too few.
- About 70% of the time is property (kind "photo": the photo comes alive with a slow camera move, nobody speaks) and about 30% is Max presenting (kind "avatar", or "end" for the last scene).
- Scene 1 must be a presenter scene at the entrance or exterior photo with a natural opening question as the line.
- The last scene is kind "end": Max invites the viewer to contact him on WhatsApp for a private viewing. onScreen "${CONTACT.action}".

SCENE RULES
- Scene seconds add up to about ${seconds}. A photo scene is 4 to 6 seconds. A presenter scene (avatar or end) is 4, 6 or 8 seconds and never more than ${MAX_TALK_SECONDS}.
- Only presenter scenes have a "line". Photo scenes have line "" and avatar "none". onScreen is at most 5 words (a fact from the listing, a room name or the location).
- Presenter scenes: avatar is "left", "right" or "center", chosen so he does not block the main feature of the photo. cue is one slow action ("look at camera", "point to the left", "open palm towards the screen"), one gesture only.
- camera is the camera angle and movement in plain words ("eye level, slow push-in", "wide, slow pan to the right"). For presenter scenes use "steady, eye level".
- purpose is one short phrase saying why the scene is there.

THE SCRIPT (lines)
- Language: ${LANG_NAME[lang]}. Natural, conversational, like a negotiator presenting to one person. Clear and concise, no exaggeration, no hype, no guarantees, no returns or "best investment" claims.
- At most ${maxUnits(1, lang)} ${lang === "zh" ? "characters" : "words"} per second of the scene (a 6 second scene allows ${maxUnits(6, lang)}). Numbers as digits.
- The only facts you may use are in FACTS. Never invent a price, size, bedroom count, feature, view, distance or renovation. If something is not in FACTS, do not mention it.
`;
}

export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  try {
    const body = await request.json();
    const propertyId = Number(body?.propertyId);
    const lang: Lang = LANGS.some((l) => l.id === body?.lang) ? body.lang : "en";
    const seconds = (LENGTHS as readonly number[]).includes(Number(body?.seconds)) ? Number(body.seconds) : 45;
    const picked: { id: number; label: string }[] = (Array.isArray(body?.photos) ? body.photos : [])
      .map((p: { id?: unknown; label?: unknown }) => ({ id: Number(p?.id), label: String(p?.label ?? "").replace(/\s+/g, " ").trim().slice(0, 40) }))
      .filter((p: { id: number }) => Number.isSafeInteger(p.id) && p.id > 0)
      .slice(0, 12);
    if (!Number.isSafeInteger(propertyId) || propertyId <= 0) return NextResponse.json({ error: "Missing listing." }, { status: 400 });
    if (picked.length < 3) return NextResponse.json({ error: "Choose at least 3 photos." }, { status: 400 });

    const supabase = await createClient();
    const { data: listing } = await supabase.from("properties").select("*").eq("id", propertyId).maybeSingle();
    if (!listing) return NextResponse.json({ error: "Listing not found." }, { status: 404 });
    const { data: rows } = await supabase.from("property_photos").select("id, photo_type, image_url").eq("property_id", propertyId).in("id", picked.map((p) => p.id));
    const byId = new Map((rows ?? []).map((r) => [Number(r.id), r]));
    const photos = picked.filter((p) => byId.has(p.id)).map((p) => ({ ...p, label: p.label || String(byId.get(p.id)?.photo_type ?? "photo").slice(0, 40) }));
    if (photos.length < 3) return NextResponse.json({ error: "Those photos do not belong to this listing." }, { status: 400 });

    const facts = factsFor(listing);
    if (facts.length === 0) return NextResponse.json({ error: "This listing has no details to write from." }, { status: 400 });
    const allowed = allowedNumbers(facts, listing);
    const userText = [`FACTS:\n${facts.map((f) => `- ${f}`).join("\n")}`, `PHOTOS (in the order chosen):\n${photos.map((p, i) => `- ${i + 1}: ${p.label}`).join("\n")}`, `Total length: about ${seconds} seconds. Language: ${LANG_NAME[lang]}.`].join("\n\n");

    let sheet = null;
    let problems: string[] = [];
    let feedback = "";
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await openai.responses.create({ model: TEXT_MODEL, instructions: instructions(lang, seconds, photos.length), input: userText + feedback });
      const parsed = parseSheet(response.output_text || "");
      if (!parsed) {
        problems = ["The AI did not return a usable storyboard."];
        feedback = "\n\nYour last answer was not valid JSON. Return only the JSON object.";
        continue;
      }
      sheet = parsed;
      problems = validateSheet(parsed, { lang, seconds, photoCount: photos.length, allowed, noHook: true });
      if (problems.length === 0) break;
      feedback = `\n\nYour last answer broke these rules. Fix them and return the full JSON again:\n${problems.map((p) => `- ${p}`).join("\n")}`;
    }
    if (!sheet) return NextResponse.json({ error: problems[0] || "Could not write the storyboard." }, { status: 500 });
    return NextResponse.json({ ok: true, sheet, photos, problems });
  } catch (error) {
    console.error("VIDEO A STORYBOARD ERROR:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not write the storyboard." }, { status: 500 });
  }
}
