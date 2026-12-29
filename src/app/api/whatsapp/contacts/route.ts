import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { createClient } from "@/lib/supabase/server";
import { parseContacts } from "@/lib/whatsapp/outreach";

/* Adds a pasted list. Numbers already saved are left exactly as they are. */
export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  const body = await request.json().catch(() => null);
  const { contacts, rejected, duplicates } = parseContacts(String(body?.text ?? ""));
  if (!contacts.length) {
    return NextResponse.json({ error: "No phone numbers found in that list." }, { status: 400 });
  }
  if (contacts.length > 2000) {
    return NextResponse.json({ error: "Please add at most 2000 contacts at a time." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("wa_contacts")
    .upsert(contacts, { onConflict: "phone", ignoreDuplicates: true })
    .select("id");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const added = data?.length ?? 0;
  return NextResponse.json({ added, alreadySaved: contacts.length - added + duplicates, rejected });
}
