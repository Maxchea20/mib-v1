import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { createClient } from "@/lib/supabase/server";
import { textPayload, withinReplyWindow } from "@/lib/whatsapp/outreach";
import { sendWhatsApp, whatsappConfig } from "@/lib/whatsapp/server";

/* A typed answer to someone who wrote in the last 24 hours. */
export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  const config = whatsappConfig();
  if (!config) return NextResponse.json({ error: "WhatsApp is not set up yet." }, { status: 503 });

  const body = await request.json().catch(() => null);
  const contactId = Number(body?.contactId);
  const text = String(body?.text ?? "").trim();
  if (!contactId || !text || text.length > 4000) {
    return NextResponse.json({ error: "Write a message first." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: person } = await supabase
    .from("wa_contacts")
    .select("id, phone, status, last_reply_at")
    .eq("id", contactId)
    .maybeSingle();
  if (!person) return NextResponse.json({ error: "Contact not found." }, { status: 404 });
  if (person.status === "stopped") {
    return NextResponse.json({ error: "This person asked you to stop." }, { status: 409 });
  }
  if (!withinReplyWindow(person.last_reply_at)) {
    return NextResponse.json({ error: "Their last message is over 24 hours old, so WhatsApp only allows a template now." }, { status: 409 });
  }

  const result = await sendWhatsApp(config, textPayload(person.phone, text));
  if (!result.id) return NextResponse.json({ error: result.error }, { status: 502 });

  await supabase.from("wa_messages").insert({
    contact_id: person.id, direction: "out", body: text, wa_message_id: result.id,
  });
  return NextResponse.json({ ok: true });
}
