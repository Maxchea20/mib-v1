import OpenAI from "openai";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { TEXT_MODEL } from "@/lib/aiModels";
import { CONTACT } from "@/lib/hookPoster";
import { LANGS, LENGTHS, MAX_HOOK_SECONDS, MAX_TALK_SECONDS, allowedNumbers, factsFor, maxUnits, parseSheet, validateSheet, type Lang } from "@/lib/director";

export const maxDuration = 120;

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const LANG_NAME: Record<Lang, string> = { en: "English", zh: "Simplified Chinese (Mandarin, as spoken in Malaysia)", ms: "Bahasa Malaysia" };

function instructions(lang: Lang, seconds: number, photoCount: number, topicMode: boolean) {
  return `
You are the director of a short vertical social video (TikTok / Reels) for Max Chea, a property agent in Ipoh, Perak, Malaysia.
You write the script and decide the scenes. You never describe how to generate images or video.
Return ONE JSON object only: {"title": string, "scenes": Scene[]} with no other text.

Scene = {"n": number, "seconds": integer, "kind": "hook"|"avatar"|"photo"|"end", "photo": number|null, "avatar": "none"|"left"|"right"|"center", "cue": string, "line": string, "onScreen": string}

STRUCTURE
- Scene 1: kind "hook", ${MAX_HOOK_SECONDS} seconds or less, avatar "none", line "" (empty), onScreen = the headline of the hook poster (the biggest idea, at most 5 words).
- Then 2 to 5 scenes of kind "avatar" (the presenter talks) or "photo" (only the photo and words, no talking, 2-4 seconds).
- Last scene: kind "end", the presenter says a short call to action to ask Max on WhatsApp. onScreen "${CONTACT.action}".
- The scene seconds must add up to about ${seconds} seconds.
- A talking scene (avatar or end) is at most ${MAX_TALK_SECONDS} seconds. Short scenes are better than long ones.

SPOKEN LINES
- Language of "line" and "onScreen": ${LANG_NAME[lang]}.
- Every line must be easy to say at a relaxed pace: at most ${maxUnits(1, lang) === 4 ? "4 Chinese characters" : "2.4 words"} per second of the scene (for example a 6 second scene allows ${maxUnits(6, lang)} ${lang === "zh" ? "characters" : "words"}).
- Plain, friendly, direct, like Max talking to one person. No hype words, no "best investment", no guarantees, no ROI or return promises.
- Write numbers as digits, never as words.
- First talking line repeats the hook idea in a different way, to keep viewers watching.

${topicMode ? `TOPIC VIDEO
- There are no property photos: every "photo" must be null.
- Teach one simple idea. No statistics and no legal advice. Where rules differ by place, say to check with the local council or the relevant authority.` : `PROPERTY VIDEO
- The only facts you may use are in FACTS. Never invent a price, size, bedroom count, feature, view, distance, renovation or return. If something is not in FACTS, do not mention it.
- Photos available: ${photoCount}. "photo" is the number of the listing photo shown behind the scene, from 1 to ${photoCount}, or null for the hook scene only. Every other scene, the closing scene included, needs a photo. Show the exterior first, then the strongest features, using different photos.
- The photo is the real property. Never change it.`}

DIRECTION (what the presenter does, "cue")
- Presenter is "left", "right" or "center", never covering the main subject of the photo.
- cue is one simple, slow action: "look at camera", "point to the left", "open palm towards the screen", "smile and nod". At most one gesture per scene. No walking, no fast movement, no looking away.
`;
}

export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  try {
    const body = await request.json();
    const lang: Lang = LANGS.some((l) => l.id === body?.lang) ? body.lang : "en";
    const seconds = (LENGTHS as readonly number[]).includes(Number(body?.seconds)) ? Number(body.seconds) : 30;
    const topic = String(body?.topic ?? "").replace(/\s+/g, " ").trim().slice(0, 400);
    const listing = body?.listing && typeof body.listing === "object" ? body.listing : null;
    const topicMode = !listing;

    if (topicMode && !topic) return NextResponse.json({ success: false, error: "Type the topic first." }, { status: 400 });

    const photos: { photo_type?: string | null; image_url?: string | null }[] = listing && Array.isArray(listing.property_photos) ? listing.property_photos.filter((p: { image_url?: string | null }) => !!p?.image_url).slice(0, 9) : [];
    const photoLabels = photos.map((p) => String(p.photo_type ?? "").slice(0, 30));
    const facts = topicMode ? [`Topic: ${topic}`] : factsFor(listing);
    if (!topicMode && facts.length === 0) return NextResponse.json({ success: false, error: "This listing has no details to write from." }, { status: 400 });
    if (!topicMode && photos.length === 0) return NextResponse.json({ success: false, error: "Add at least one photo to this listing first." }, { status: 400 });

    const hookStyle = String(body?.style ?? "").slice(0, 30);
    const userText = [
      `FACTS:\n${facts.map((f) => `- ${f}`).join("\n")}`,
      photos.length ? `PHOTOS:\n${photoLabels.map((l, i) => `- ${i + 1}: ${l || "photo"}`).join("\n")}` : "",
      hookStyle ? `Hook style asked for: ${hookStyle}` : "",
      `Total length: about ${seconds} seconds. Language: ${LANG_NAME[lang]}.`,
    ].filter(Boolean).join("\n\n");

    const allowed = topicMode ? undefined : allowedNumbers(facts, listing);
    let problems: string[] = [];
    let sheet = null;
    let feedback = "";

    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await openai.responses.create({
        model: TEXT_MODEL,
        instructions: instructions(lang, seconds, photos.length, topicMode),
        input: userText + feedback,
      });
      const parsed = parseSheet(response.output_text || "");
      if (!parsed) {
        problems = ["The AI did not return a usable script."];
        feedback = "\n\nYour last answer was not valid JSON. Return only the JSON object.";
        continue;
      }
      sheet = parsed;
      problems = validateSheet(parsed, { lang, seconds, photoCount: photos.length, allowed });
      if (problems.length === 0) break;
      feedback = `\n\nYour last answer broke these rules. Fix them and return the full JSON again:\n${problems.map((p) => `- ${p}`).join("\n")}`;
    }

    if (!sheet) return NextResponse.json({ success: false, error: problems[0] || "Could not write the script." }, { status: 500 });
    return NextResponse.json({ success: true, sheet, photoLabels, problems });
  } catch (error) {
    console.error("DIRECTOR ERROR:", error);
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Could not write the director sheet." }, { status: 500 });
  }
}
