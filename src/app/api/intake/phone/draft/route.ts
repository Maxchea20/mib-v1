import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { createClient } from "@/lib/supabase/server";
import { askOpenAI } from "@/lib/intakeParse/ai.mjs";
import { buildPropertyRow, isEmptyFacts, normalizeFields, redactContacts, reconcileCategory } from "@/lib/intakeParse/parse.mjs";
import { enrichFromText } from "@/lib/intakeParse/fields.mjs";
import { buildTitle } from "@/lib/intakeParse/title.mjs";

/*
| LIST FROM MY PHONE, step 1: the pasted description becomes a DRAFT listing (Inactive, not public).
| Same reading as Becky on the desktop: contacts are removed before OpenAI sees the text, only facts
| written in the text are used, and the title follows our style. The photos are added in step 2.
*/

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const bad = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  if (!process.env.OPENAI_API_KEY) return bad("OPENAI_API_KEY is not set on the server.", 500);

  let body: { text?: unknown; agent?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    return bad("Send the description as JSON.");
  }
  const text = typeof body.text === "string" ? body.text.trim() : "";
  const agent = typeof body.agent === "string" ? body.agent.trim().slice(0, 80) : "";
  if (text.length < 20) return bad("Paste the description first (it looks too short).");
  if (text.length > 20_000) return bad("That description is too long.");

  const notes: string[] = [];
  let fields;
  try {
    const answer = await askOpenAI(redactContacts(text), { apiKey: process.env.OPENAI_API_KEY });
    const out = normalizeFields(answer);
    fields = out.fields;
    notes.push(...out.notes);
  } catch (e) {
    return bad(e instanceof Error ? e.message : "OpenAI could not read the description.", 502);
  }
  if (isEmptyFacts(fields)) return bad("No property details could be found in that text. Check that you pasted the full description.", 422);

  const more = enrichFromText(fields, text);
  fields = more.fields;
  if (more.note) notes.push(more.note);
  const fixed = reconcileCategory(fields, text);
  fields = fixed.fields;
  if (fixed.note) notes.push(fixed.note);
  fields = { ...fields, title: buildTitle(fields) };

  const supabase = await createClient();
  const { data, error } = await supabase.from("properties").insert([buildPropertyRow(fields, agent || null)]).select("id").single();
  if (error || !data) return bad(`Could not save the draft listing: ${error?.message ?? "no id returned"}`, 500);

  return NextResponse.json({ ok: true, propertyId: data.id, title: fields.title, category: fields.category, notes });
}
