import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { getScheme, priceData, searchSchemes } from "@/lib/kintaPrices.server";

/*
| Kinta price check lookups for the listing page: search taman names, or get one taman's numbers.
| Read only. The numbers come from the registered sales file built by scripts/build-kinta-prices.mjs.
*/

export async function GET(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  const url = new URL(request.url);
  const key = url.searchParams.get("scheme");
  if (key) {
    const entry = getScheme(key.slice(0, 120));
    if (!entry) return NextResponse.json({ error: "Taman not found" }, { status: 404 });
    return NextResponse.json({ key, entry });
  }
  const q = (url.searchParams.get("q") ?? "").slice(0, 60);
  return NextResponse.json({ hits: searchSchemes(priceData(), q) });
}
