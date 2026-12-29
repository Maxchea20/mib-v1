import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { createClient } from "@/lib/supabase/server";
import { clampBatch, templatePayload } from "@/lib/whatsapp/outreach";
import { sendWhatsApp, whatsappConfig } from "@/lib/whatsapp/server";

export const maxDuration = 300;

/* Sends the approved template to the next few people who have never been messaged. */
export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  const config = whatsappConfig();
  if (!config) {
    return NextResponse.json({ error: "WhatsApp is not set up yet (access token and phone number ID)." }, { status: 503 });
  }

  const body = await request.json().catch(() => null);
  const template = String(body?.template ?? "").trim();
  const language = String(body?.language ?? "").trim();
  const useName = body?.useName !== false;
  if (!/^[a-z0-9_]+$/.test(template) || !/^[a-z]{2}(_[A-Z]{2})?$/.test(language)) {
    return NextResponse.json({ error: "Enter the template name and language exactly as approved by Meta." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: queue, error } = await supabase
    .from("wa_contacts")
    .select("id, name, phone")
    .eq("status", "new")
    .order("id")
    .limit(clampBatch(body?.limit));
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!queue?.length) return NextResponse.json({ sent: 0, failed: 0 });

  let sent = 0;
  let failed = 0;
  for (const person of queue) {
    // Claim the row first, so a double press cannot message anyone twice.
    const { data: claimed } = await supabase
      .from("wa_contacts")
      .update({ status: "sending", error: null })
      .eq("id", person.id)
      .eq("status", "new")
      .select("id");
    if (!claimed?.length) continue;

    const result = await sendWhatsApp(
      config,
      templatePayload(person.phone, template, language, useName ? person.name : null)
    );

    if (result.id) {
      sent++;
      await supabase.from("wa_messages").insert({
        contact_id: person.id, direction: "out", body: `Template: ${template}`, wa_message_id: result.id,
      });
      await supabase.from("wa_contacts")
        .update({ status: "sent", last_sent_at: new Date().toISOString() })
        .eq("id", person.id)
        .eq("status", "sending");
    } else {
      failed++;
      await supabase.from("wa_contacts").update({ status: "failed", error: result.error }).eq("id", person.id);
      // A wrong template or token fails for everyone: stop after the first.
      if (sent === 0) return NextResponse.json({ sent, failed, error: result.error }, { status: 502 });
    }
  }
  return NextResponse.json({ sent, failed });
}
