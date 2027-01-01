import OpenAI from "openai";
import { NextResponse } from "next/server";
import { STRATEGY_MODEL } from "@/lib/aiModels";
import { requireUser } from "@/lib/apiAuth";
import { HOOK_SCHEMA, hookInstructions, readHooks } from "@/lib/hookIdeas";
import { LISTING_FIELDS } from "@/lib/listingStrategy";
import type { VideoLang } from "@/lib/quickVideo/plan";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 60;

const fail = (error: string, status: number) => NextResponse.json({ success: false, error }, { status });

/** Gives opening lines for a listing's Quick Video. It saves nothing. */
export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  const body = await request.json().catch(() => ({}));
  const listingId = Number(body?.listingId);
  if (!Number.isSafeInteger(listingId) || listingId <= 0) return fail("Choose a listing first.", 400);
  const lang: VideoLang = body.lang === "ms" || body.lang === "zh" ? body.lang : "en";
  const showPrice = body.showPrice !== false;
  const seen: string[] = (Array.isArray(body.seen) ? body.seen : []).filter((s: unknown): s is string => typeof s === "string").slice(-30).map((s: string) => s.slice(0, 80));

  try {
    // The signed-in user's own client, so the database's access rules apply.
    const supabase = await createClient();
    const { data: row, error } = await supabase.from("properties").select("*").eq("id", listingId).maybeSingle();
    if (error) return fail("Could not read the listing.", 500);
    if (!row) return fail("Listing not found.", 404);

    const listing = Object.fromEntries([...LISTING_FIELDS, "city"].map((f) => [f, row[f]]).filter(([, v]) => v !== null && v !== undefined && v !== ""));

    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 50_000, maxRetries: 0 });
    const response = await openai.responses.create({
      model: STRATEGY_MODEL,
      reasoning: { effort: "medium" },
      instructions: hookInstructions(lang, showPrice),
      input: `LISTING DATA:\n${JSON.stringify(listing)}${seen.length ? `\n\nALREADY SHOWN, give fresh ones:\n${JSON.stringify(seen)}` : ""}`,
      text: { format: { type: "json_schema", name: "hook_ideas", strict: true, schema: HOOK_SCHEMA } },
    });

    const hooks = readHooks(response.output_text, lang, listing, showPrice, seen);
    if (hooks.length === 0) return fail("No good ideas came back this time. Please try again.", 502);
    return NextResponse.json({ success: true, hooks });
  } catch (error) {
    console.error("HOOK IDEAS ERROR:", error);
    const status = (error as { status?: number } | null)?.status;
    return fail(status === 429 ? "OpenAI refused: too many requests, or the credit has run out." : "Could not get hook ideas. Please try again.", 502);
  }
}
