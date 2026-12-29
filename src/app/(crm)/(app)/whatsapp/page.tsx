export const dynamic = "force-dynamic";

import { createClient } from "@/lib/supabase/server";
import WhatsAppDesk, { type Contact, type Message } from "@/components/whatsapp/WhatsAppDesk";

export const metadata = { title: "WhatsApp" };

export default async function WhatsAppPage() {
  const supabase = await createClient();

  // Newest replies first, so they are never cut off by the row limit.
  const [contacts, messages, waiting] = await Promise.all([
    supabase.from("wa_contacts")
      .select("id, name, phone, status, error, last_reply_at")
      .order("last_reply_at", { ascending: false, nullsFirst: false })
      .order("id")
      .limit(1000),
    supabase.from("wa_messages")
      .select("id, contact_id, direction, body, created_at")
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase.from("wa_contacts").select("id", { count: "exact", head: true }).eq("status", "new"),
  ]);

  if (contacts.error || messages.error) {
    return (
      <div className="space-y-2">
        <h1 className="text-3xl font-bold text-black">WhatsApp</h1>
        <p className="text-sm text-stone-700">
          Not ready yet: {(contacts.error ?? messages.error)?.message}
        </p>
      </div>
    );
  }

  const ready = Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);

  return (
    <WhatsAppDesk
      ready={ready}
      waiting={waiting.count ?? 0}
      contacts={(contacts.data ?? []) as Contact[]}
      messages={((messages.data ?? []) as Message[]).reverse()}
    />
  );
}
