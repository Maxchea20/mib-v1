import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isStop, nextStatus, parseWebhook, validSignature, type Status } from "@/lib/whatsapp/outreach";

/*
| Meta calls this with replies and delivery reports. It has no login, so it is
| open in proxy.ts and protected by Meta's signature instead.
*/

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const expected = process.env.WHATSAPP_VERIFY_TOKEN;
  if (expected && q.get("hub.mode") === "subscribe" && q.get("hub.verify_token") === expected) {
    return new Response(q.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

export async function POST(request: Request) {
  const raw = await request.text();
  if (!validSignature(raw, request.headers.get("x-hub-signature-256"), process.env.WHATSAPP_APP_SECRET ?? "")) {
    return new Response("Forbidden", { status: 403 });
  }

  const { incoming, reports } = parseWebhook(JSON.parse(raw), process.env.WHATSAPP_PHONE_NUMBER_ID ?? "");
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
  // A thrown error returns 500, and Meta sends the same event again later.
  const must = <T extends { error: { message: string } | null }>(result: T) => {
    if (result.error) throw new Error(result.error.message);
    return result;
  };

  for (const message of incoming) {
    must(await db.from("wa_contacts").upsert(
      { phone: message.from, name: message.name, status: "replied" },
      { onConflict: "phone", ignoreDuplicates: true }
    ));
    const { data: person } = must(await db.from("wa_contacts").select("id, status").eq("phone", message.from).single());
    if (!person) continue;
    must(await db.from("wa_messages").upsert(
      { contact_id: person.id, direction: "in", body: message.body, wa_message_id: message.id },
      { onConflict: "wa_message_id", ignoreDuplicates: true }
    ));
    must(await db.from("wa_contacts").update({
      status: person.status === "stopped" || isStop(message.body) ? "stopped" : "replied",
      last_reply_at: new Date().toISOString(),
    }).eq("id", person.id));
  }

  for (const report of reports) {
    const { data: message } = must(
      await db.from("wa_messages").select("contact_id").eq("wa_message_id", report.id).maybeSingle()
    );
    if (!message) continue;
    const { data: person } = must(await db.from("wa_contacts").select("status").eq("id", message.contact_id).single());
    if (!person) continue;
    const status = nextStatus(person.status as Status, report.status);
    if (status === person.status) continue;
    must(await db.from("wa_contacts")
      .update({ status, error: status === "failed" ? report.error : null })
      .eq("id", message.contact_id)
      .eq("status", person.status));
  }

  return NextResponse.json({ ok: true });
}
