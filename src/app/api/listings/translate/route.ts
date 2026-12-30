import OpenAI from "openai";
import { STRATEGY_MODEL } from "@/lib/aiModels";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { createClient } from "@/lib/supabase/server";
import { INSTRUCTIONS, buildInput, hasContent, parseTranslation, sourceHash, sourceOf, translationState, updateFor } from "@/lib/listingTranslate";

/*
| Translates ONE listing's title, description and highlights into Bahasa Malaysia and Simplified
| Chinese, and saves them in the listing. The MIB Translations page calls this once per listing, so
| each call stays well inside the 60 second limit. The public website never calls OpenAI: it only
| reads the saved text.
*/

export const maxDuration = 60;

const COLUMNS = "id, title, description, highlights, title_ms, title_zh, description_ms, description_zh, highlights_ms, highlights_zh, translated_hash";

export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json({ success: false, error: "OpenAI is not set up on this server." }, { status: 503 });
  }

  const body = await request.json().catch(() => ({}));
  const id = Number(body?.id);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return NextResponse.json({ success: false, error: "Listing id is required." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: row, error: readError } = await supabase.from("properties").select(COLUMNS).eq("id", id).maybeSingle();

  if (readError) {
    const missing = /title_ms|translated_hash/.test(readError.message) && /does not exist|schema cache/i.test(readError.message);
    return NextResponse.json(
      { success: false, error: missing ? "One-time setup needed: run supabase/audit/15_listing_translations.sql in Supabase." : "Could not read the listing." },
      { status: missing ? 503 : 500 }
    );
  }
  if (!row) return NextResponse.json({ success: false, error: "Listing not found." }, { status: 404 });

  const src = sourceOf(row);
  if (!hasContent(src)) {
    return NextResponse.json({ success: true, state: "empty", message: "Nothing to translate: this listing has no title, description or highlights." });
  }

  // Already up to date: nothing to do unless asked to redo it.
  if (body?.force !== true && translationState(row) === "done") {
    return NextResponse.json({ success: true, state: "done", message: "Already translated." });
  }

  try {
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const response = await openai.responses.create({
      model: STRATEGY_MODEL,
      instructions: INSTRUCTIONS,
      input: buildInput(src),
    });

    const translation = parseTranslation(response.output_text ?? "", src);
    if (!translation) {
      // One more try: a rare bad reply is usually fine the second time.
      const retry = await openai.responses.create({ model: STRATEGY_MODEL, instructions: INSTRUCTIONS, input: buildInput(src) });
      const second = parseTranslation(retry.output_text ?? "", src);
      if (!second) {
        return NextResponse.json({ success: false, error: "The translation did not come back in a usable form. Nothing was saved. Try again." }, { status: 502 });
      }
      return await save(supabase, id, second, src);
    }

    return await save(supabase, id, translation, src);
  } catch (error) {
    console.error("Listing translation error:", error);
    return NextResponse.json({ success: false, error: "The translation service failed. Nothing was saved. Try again." }, { status: 502 });
  }
}

async function save(
  supabase: Awaited<ReturnType<typeof createClient>>,
  id: number,
  translation: NonNullable<ReturnType<typeof parseTranslation>>,
  src: ReturnType<typeof sourceOf>
) {
  const update = updateFor(translation, src);
  const { error } = await supabase.from("properties").update(update).eq("id", id);
  if (error) return NextResponse.json({ success: false, error: "Translated, but could not save it." }, { status: 500 });
  return NextResponse.json({ success: true, state: "done", ms: translation.ms, zh: translation.zh, hash: sourceHash(src) });
}
