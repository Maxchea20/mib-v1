import PostingNav from "@/components/marketing/PostingNav";
export const dynamic = "force-dynamic";

import YearPlan, { type PlanListingRow } from "@/components/YearPlan";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Year plan" };

type Props = { searchParams: Promise<{ m?: string }> };

export default async function YearPlanPage({ searchParams }: Props) {
  const { m } = await searchParams;
  const month = Number(m);
  const supabase = await createClient();

  // Reads with the logged-in user's own access, like the other CRM pages.
  const { data } = await supabase
    .from("properties")
    .select("id, title, headline, category, purpose, price, status, is_public, area, city, property_type, property_sub_type, land_type")
    .eq("status", "Available")
    .order("id", { ascending: false })
    .limit(500);

  const listings: PlanListingRow[] = (data ?? []).map((r) => ({
    id: r.id,
    title: r.headline || r.title || `Listing ${r.id}`,
    category: r.category ?? null,
    purpose: r.purpose ?? null,
    price: r.price ?? null,
    isPublic: r.is_public === true,
    place: r.area || r.city || null,
    property_type: r.property_type ?? null,
    property_sub_type: r.property_sub_type ?? null,
    land_type: r.land_type ?? null,
  }));

  return (
    <>
      <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6"><PostingNav /></div>
      <YearPlan listings={listings} initialMonth={Number.isInteger(month) && month >= 0 && month <= 11 ? month : null} />
    </>
  );
}
