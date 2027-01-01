import OpenAI from "openai";
import { NextResponse } from "next/server";
import { STRATEGY_MODEL } from "@/lib/aiModels";
import { requireUser } from "@/lib/apiAuth";
import { HEADLINE_INSTRUCTIONS, HEADLINE_SCHEMA, headlineFacts, readHeadlines, tenureConflict } from "@/lib/headlineIdeas";

export const maxDuration = 60;

const fail = (error: string, status: number) => NextResponse.json({ success: false, error }, { status });

/** Gives iProperty headlines for the listing as it stands on the form, saved or not. It saves nothing. */
export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  const body = await request.json().catch(() => ({}));
  const facts = headlineFacts(body?.listing);
  if (!facts.title) return fail("Type the listing name first.", 400);
  const seen: string[] = (Array.isArray(body.seen) ? body.seen : []).filter((s: unknown): s is string => typeof s === "string").slice(-30).map((s: string) => s.slice(0, 80));

  try {
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 50_000, maxRetries: 0 });
    const response = await openai.responses.create({
      model: STRATEGY_MODEL,
      reasoning: { effort: "medium" },
      instructions: HEADLINE_INSTRUCTIONS,
      input: `LISTING DATA:\n${JSON.stringify(facts)}${seen.length ? `\n\nALREADY SHOWN, give fresh ones:\n${JSON.stringify(seen)}` : ""}`,
      text: { format: { type: "json_schema", name: "headline_ideas", strict: true, schema: HEADLINE_SCHEMA } },
    });

    const headlines = readHeadlines(response.output_text, facts, seen);
    if (headlines.length === 0) return fail("No good headlines came back this time. Please try again.", 502);
    return NextResponse.json({ success: true, headlines, tenureConflict: tenureConflict(facts) });
  } catch (error) {
    console.error("HEADLINE IDEAS ERROR:", error);
    const status = (error as { status?: number } | null)?.status;
    return fail(status === 429 ? "OpenAI refused: too many requests, or the credit has run out." : "Could not get headlines. Please try again.", 502);
  }
}
