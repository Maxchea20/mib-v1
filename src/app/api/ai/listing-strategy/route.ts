import OpenAI from "openai";
import { NextResponse } from "next/server";
import { STRATEGY_MODEL, TEXT_MODEL } from "@/lib/aiModels";
import { requireUser } from "@/lib/apiAuth";
import { captionLang, withContact } from "@/lib/facebookCaption";
import { LISTING_FIELDS, STRATEGY_SCHEMA, analysisPhotos, postProblem, readStrategy, strategyInstructions, type Strategy } from "@/lib/listingStrategy";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 300;

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

/** Status and message for the owner's screen, with any key-like text removed. */
function describeError(e: unknown): string {
  const err = e as { status?: number; message?: string } | null;
  return [err?.status ? `HTTP ${err.status}` : "", err?.message ?? String(e)]
    .filter(Boolean)
    .join(" | ")
    .replace(/sk-[A-Za-z0-9_\-*.]{6,}/g, "sk-…")
    .replace(/\s+/g, " ")
    .slice(0, 300);
}

const fail = (error: string, status: number, detail?: string) => NextResponse.json({ success: false, error, detail }, { status });

/** Reads the listing and its photos, then returns a ready post and the photos to use. It saves and publishes nothing. */
export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  try {
    const body = await request.json();
    const listingId = Number(body?.listingId);
    if (!Number.isSafeInteger(listingId) || listingId <= 0) return fail("Choose a listing first.", 400);

    // The signed-in user's own client, so the database's access rules apply.
    const supabase = await createClient();
    const { data: row, error } = await supabase
      .from("properties")
      .select("*, property_photos ( photo_type, image_url, sort_order, created_at )")
      .eq("id", listingId)
      .maybeSingle();
    if (error) return fail("Could not read the listing.", 500, error.message);
    if (!row) return fail("Listing not found.", 404);

    const listing = Object.fromEntries(LISTING_FIELDS.map((f) => [f, row[f]]).filter(([, v]) => v !== null && v !== undefined && v !== ""));
    const photos = analysisPhotos(row.property_photos, process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");

    const lang = captionLang(body?.language);

    const ask = (model: string, again: string) => openai.responses.create({
      model,
      reasoning: { effort: "medium" },
      instructions: strategyInstructions(body?.platform, lang),
      input: [
        {
          role: "user",
          content: [
            { type: "input_text", text: `LISTING DATA:\n${JSON.stringify(listing)}\n\n${photos.length ? `${photos.length} photo(s) follow.` : "No photos could be supplied."}` },
            ...photos.flatMap((p) => [
              { type: "input_text" as const, text: `Photo ${p.n} (saved as: ${p.type})` },
              { type: "input_image" as const, image_url: p.url, detail: "auto" as const },
            ]),
            ...(again ? [{ type: "input_text" as const, text: again }] : []),
          ],
        },
      ],
      text: { format: { type: "json_schema", name: "listing_strategy", strict: true, schema: STRATEGY_SCHEMA } },
    });

    // If this account cannot use the stronger model, still write the post with the usual one.
    const write = (again = "") => ask(STRATEGY_MODEL, again).catch((e: { status?: number }) => {
      if (e?.status === 403 || e?.status === 404) return ask(TEXT_MODEL, again);
      throw e;
    });

    // The AI sometimes stops after the opening line. Check the post, and have it written once more if it is not finished.
    const check = (text: string) => {
      let post: Strategy | null = null;
      try {
        post = readStrategy(text, photos);
      } catch {
        // cut off or empty: treated the same as a post that is too short
      }
      return { post, problem: post ? postProblem(post.caption, lang, row) : { short: true, missing: [] } };
    };

    let result = check((await write()).output_text);
    if (result.problem) {
      const first = result;
      const why = [first.problem?.short ? "it stopped before the post was finished" : "", ...(first.problem?.missing ?? []).map((m) => `the ${m} was missing`)].filter(Boolean).join(" and ");
      console.warn("LISTING STRATEGY: writing again,", why);
      try {
        result = check((await write(`An earlier draft was rejected because ${why}. Write the COMPLETE post this time: opening hook, property details, price, location and a call to action.`)).output_text);
      } catch (e) {
        if (first.problem?.short) throw e;
      }
      // Never swap a full first post for an unfinished second one.
      if (result.problem?.short && !first.problem?.short) result = first;
    }

    if (!result.post || result.problem?.short) return fail("The AI wrote an unfinished post twice, so it is not shown. Please press the button again.", 502);
    const missing = result.problem?.missing ?? [];
    return NextResponse.json({
      success: true,
      content: withContact(result.post.caption, lang),
      photoUrls: result.post.photoUrls,
      note: missing.length > 0 ? `Please check this post before using it: the ${missing.join(" and ")} may be missing.` : undefined,
    });
  } catch (error) {
    console.error("LISTING STRATEGY ERROR:", error);
    return fail("Failed to write the post.", 500, describeError(error));
  }
}
