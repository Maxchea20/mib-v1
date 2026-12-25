import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { creditBalance } from "@/lib/walkthrough/runway";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** How many Runway credits are left (read only, spends nothing). */
export async function GET() {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  try {
    return NextResponse.json({ credits: await creditBalance() });
  } catch (e) {
    return NextResponse.json({ credits: null, error: e instanceof Error ? e.message : "No Runway key." });
  }
}
