import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { createClient } from "@/lib/supabase/server";
import {
  planChange, planLink, planRemove, undoOf,
  type LinkRole, type LinkState, type Plan, type Step,
} from "@/lib/contactLinks";

/*
|--------------------------------------------------------------------------
| CONTACT <-> LISTING LINKS (made by hand on the contact page)
|--------------------------------------------------------------------------
|
|   POST   { propertyId, role }   link a contact to a listing as "buyer" or "owner"
|   PATCH  { propertyId, role }   switch an existing link to the other role
|   DELETE ?propertyId=...        remove the link (never the listing or the contact)
|
| Runs as the logged-in user, so the database's own row security applies.
| Owner = properties.owner_id (one owner per listing). Buyer = listing_buyers.
| What is allowed is decided in src/lib/contactLinks.ts (unit-tested).
|
*/

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const bad = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
const MISSING_TABLE = "The Buyer links table is not set up yet. Run supabase/audit/13_listing_buyers.sql in Supabase once, then try again.";

type Db = Awaited<ReturnType<typeof createClient>>;

function isMissingTable(error: { code?: string; message?: string } | null) {
  return !!error && (error.code === "42P01" || error.code === "PGRST205" || /listing_buyers/.test(error.message ?? ""));
}

async function runStep(db: Db, step: Step, contactId: number, propertyId: number): Promise<{ message: string; missingTable?: boolean } | null> {
  switch (step.kind) {
    case "addBuyer": {
      const { error } = await db.from("listing_buyers").insert({ contact_id: contactId, property_id: propertyId });
      if (error) return { message: error.message, missingTable: isMissingTable(error) };
      return null;
    }
    case "removeBuyer": {
      const { error } = await db.from("listing_buyers").delete().eq("contact_id", contactId).eq("property_id", propertyId);
      return error ? { message: error.message, missingTable: isMissingTable(error) } : null;
    }
    case "setOwner": {
      // only when nobody owns it yet: a second person clicking at the same moment cannot take it over
      const { data, error } = await db.from("properties").update({ owner_id: contactId }).eq("id", propertyId).is("owner_id", null).select("id");
      if (error) return { message: error.message };
      return data && data.length > 0 ? null : { message: "Someone else became the Owner of this listing a moment ago. Reload the page." };
    }
    case "clearOwner": {
      // only this contact's own ownership is ever cleared
      const { error } = await db.from("properties").update({ owner_id: null }).eq("id", propertyId).eq("owner_id", contactId);
      return error ? { message: error.message } : null;
    }
  }
}

async function readState(db: Db, contactId: number, propertyId: number): Promise<{ state: LinkState } | { response: NextResponse }> {
  const { data: contact } = await db.from("buyers").select("id").eq("id", contactId).maybeSingle();
  if (!contact) return { response: bad("Contact not found.", 404) };

  const { data: property } = await db.from("properties").select("id, owner_id").eq("id", propertyId).maybeSingle();
  if (!property) return { response: bad("Listing not found.", 404) };

  const ownerId = property.owner_id === null || property.owner_id === undefined ? null : Number(property.owner_id);
  let ownerName: string | null = null;
  if (ownerId !== null && ownerId !== contactId) {
    const { data: owner } = await db.from("buyers").select("name").eq("id", ownerId).maybeSingle();
    ownerName = (owner?.name as string | undefined) ?? null;
  }

  const { data: link, error } = await db.from("listing_buyers").select("contact_id").eq("contact_id", contactId).eq("property_id", propertyId).maybeSingle();
  // The table may not exist yet. Reading is still fine for owner links; a buyer step reports the real problem.
  const isBuyer = !error && !!link;
  return { state: { contactId, ownerId, ownerName, isBuyer } };
}

async function execute(db: Db, plan: Plan, contactId: number, propertyId: number) {
  if (!plan.ok) return bad(plan.error, plan.status);
  const done: Step[] = [];
  for (const step of plan.steps) {
    const failure = await runStep(db, step, contactId, propertyId);
    if (failure) {
      // put back what already happened, so a half-finished change never stays
      for (const finished of done.reverse()) await runStep(db, undoOf(finished), contactId, propertyId);
      return bad(failure.missingTable ? MISSING_TABLE : failure.message, failure.missingTable ? 503 : 500);
    }
    done.push(step);
  }
  return NextResponse.json({ ok: true });
}

type Ids = { ok: true; contactId: number; propertyId: number } | { ok: false; error: string };

function ids(contactParam: string, propertyValue: unknown): Ids {
  const contactId = Number(contactParam);
  const propertyId = Number(propertyValue);
  if (!Number.isSafeInteger(contactId) || contactId <= 0) return { ok: false, error: "Missing contact." };
  if (!Number.isSafeInteger(propertyId) || propertyId <= 0) return { ok: false, error: "Choose a listing." };
  return { ok: true, contactId, propertyId };
}

const roleOf = (v: unknown): LinkRole | null => (v === "buyer" || v === "owner" ? v : null);

async function body(request: Request): Promise<Record<string, unknown>> {
  try {
    const b = await request.json();
    return b && typeof b === "object" ? (b as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function POST(request: Request, { params }: Ctx) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const b = await body(request);
  const parsed = ids((await params).id, b.propertyId);
  if (!parsed.ok) return bad(parsed.error);
  const role = roleOf(b.role);
  if (!role) return bad("Choose Buyer or Owner.");

  const db = await createClient();
  const read = await readState(db, parsed.contactId, parsed.propertyId);
  if ("response" in read) return read.response;
  return execute(db, planLink(role, read.state), parsed.contactId, parsed.propertyId);
}

export async function PATCH(request: Request, { params }: Ctx) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const b = await body(request);
  const parsed = ids((await params).id, b.propertyId);
  if (!parsed.ok) return bad(parsed.error);
  const role = roleOf(b.role);
  if (!role) return bad("Choose Buyer or Owner.");

  const db = await createClient();
  const read = await readState(db, parsed.contactId, parsed.propertyId);
  if ("response" in read) return read.response;
  return execute(db, planChange(role, read.state), parsed.contactId, parsed.propertyId);
}

export async function DELETE(request: Request, { params }: Ctx) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const parsed = ids((await params).id, new URL(request.url).searchParams.get("propertyId"));
  if (!parsed.ok) return bad(parsed.error);

  const db = await createClient();
  const read = await readState(db, parsed.contactId, parsed.propertyId);
  if ("response" in read) return read.response;
  return execute(db, planRemove(read.state), parsed.contactId, parsed.propertyId);
}
