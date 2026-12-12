import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { createClient } from "@/lib/supabase/server";
import { evaluate, inScope, rankMatches, type Rec } from "@/lib/cobrokeMatch";
import { LIVE_STATUSES, orderedPhotoUrls, type SharePhoto } from "@/lib/shareKit";
import { thumbUrlFor } from "@/lib/photoSize";

/*
| Cobroke match: compares one inquiry with Max's own listings first, then the co-agents' listings. Read only, nothing is saved.
| Only listings of the SAME category (and buy/rent purpose) are returned, best match first, each with
| a row per requirement (wanted, has, tick or cross) and a small photo.
*/

export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  const supabase = await createClient();

  try {
    const body = await request.json();
    const requirements = body?.requirements as Rec | undefined;

    if (!requirements || typeof requirements !== "object") {
      return NextResponse.json({ success: false, error: "Matching requirements are required." }, { status: 400 });
    }

    const { data: properties, error } = await supabase
      .from("properties")
      .select("*, property_photos(photo_type, image_url, sort_order)");

    if (error) throw error;

    // Max's own listings: live ones. Co-agents' listings (saved from co-broke posts): anything not sold or rented.
    const all = properties ?? [];
    const mine = all.filter((p) => p.listing_agent === "Max" && LIVE_STATUSES.includes(p.status ?? ""));
    const theirs = all.filter((p) => p.listing_agent !== "Max" && !["Sold", "Rented"].includes(p.status ?? ""));

    const build = (rows: typeof all) =>
      rankMatches(
        rows
          .filter((p) => inScope(requirements, p as Rec))
          .map((p) => {
            const photos = (Array.isArray(p.property_photos) ? p.property_photos : []) as SharePhoto[];
            const urls = orderedPhotoUrls(p.category, photos);
            const listing = {
              id: p.id,
              title: p.headline || p.title || `Listing ${p.id}`,
              area: p.area ?? null,
              city: p.city ?? null,
              price: p.price ?? null,
              category: p.category ?? null,
              purpose: p.purpose ?? null,
              status: p.status ?? null,
              agent: p.listing_agent === "Max" ? null : p.cobroke_agent_name ?? p.listing_agent ?? null,
              cover: urls[0] ? thumbUrlFor(urls[0]) ?? urls[0] : null,
            };
            return { listing, evaluated: evaluate(requirements, p as Rec) };
          })
      );

    const matches = build(mine);
    const coMatches = build(theirs);

    return NextResponse.json({
      success: true,
      count: matches.length,
      coCount: coMatches.length,
      hidden: mine.length - matches.length,
      coHidden: theirs.length - coMatches.length,
      matches,
      coMatches,
    });
  } catch (error) {
    console.error("AI Listing Match Error:", error);
    return NextResponse.json({ success: false, error: "Failed to find matching listings." }, { status: 500 });
  }
}
