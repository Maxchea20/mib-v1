import OpenAI from "openai";
import { NextResponse } from "next/server";
import { TEXT_MODEL } from "@/lib/aiModels";
import { requireUser } from "@/lib/apiAuth";
import { cleanNearby } from "@/lib/cobrokeMatch";

/*
| Cobroke Match, "is it nearby?" check. The matching rules only look for the exact places a cobroke agent
| named. This asks the AI, ONCE per search, whether the places of the listings that missed on location are
| close to what was wanted. The answer is only a hint shown next to the listing: it never changes ticks
| or the order. Read only, nothing is saved.
*/

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const MAX_ASKS = 40;

export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  try {
    const body = await request.json();
    const wanted: string[] = Array.isArray(body?.wanted) ? body.wanted.map((w: unknown) => String(w).trim()).filter(Boolean).slice(0, 15) : [];
    const places: { id: number; place: string }[] = Array.isArray(body?.places)
      ? body.places
          .map((p: { id?: unknown; place?: unknown }) => ({ id: Number(p?.id), place: String(p?.place ?? "").trim().slice(0, 120) }))
          .filter((p: { id: number; place: string }) => Number.isFinite(p.id) && p.place)
          .slice(0, MAX_ASKS)
      : [];

    if (wanted.length === 0 || places.length === 0) return NextResponse.json({ success: true, nearby: {} });

    const response = await openai.responses.create({
      model: TEXT_MODEL,
      instructions: `You help a Malaysian property agent in Perak (mainly Ipoh).
A buyer wants a property in these places: ${JSON.stringify(wanted)}.
For each listing place below, say whether it is NEARBY to at least one wanted place: roughly within a 15 to 20 minute drive, or the same town or industrial area under another name.
Only say nearby when you are confident. If unsure, answer false. Do not invent places or distances.
Return ONLY JSON: {"results":[{"id":<id>,"nearby":true|false,"note":"<max 12 words, e.g. Chemor is about 15 minutes from Ipoh>"}]}`,
      input: JSON.stringify(places),
    });

    let parsed: unknown = null;
    try { parsed = JSON.parse(response.output_text); } catch { parsed = null; }
    return NextResponse.json({ success: true, nearby: cleanNearby(parsed, places.map((p) => p.id)) });
  } catch (error) {
    console.error("AI nearby check error:", error);
    return NextResponse.json({ success: false, error: "The nearby check is not available right now." }, { status: 500 });
  }
}
