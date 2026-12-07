// File: src/app/(app)/contacts/[id]/page.tsx
export const dynamic = "force-dynamic";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ContactListingLinks from "@/components/buyers/ContactListingLinks";
import { thumbUrlFor } from "@/lib/photoSize";
import { countByRole, mergeLinks, toOption } from "@/lib/contactLinks";

type Props = {
  params: Promise<{
    id: string;
  }>;
  searchParams: Promise<{
    from?: string;
    listingId?: string;
    listingTitle?: string;
  }>;
};

export default async function BuyerProfilePage({
  params,
  searchParams,
}: Props) {
  const supabase = await createClient();


  const { id } = await params;

  const {
    from,
    listingId,
    listingTitle,
  } = await searchParams;

  const { data: buyer } =
    await supabase

      .from("buyers")

      .select("*")

      .eq("id", id)

      .single();

  if (!buyer) {

    notFound();

  }

  // Every listing, for the "Link a listing" dropdown (cover photo + title)
  const { data: properties } =
    await supabase
      .from("properties")
      .select("id, title, area, city, category, price, status, owner_id, property_photos ( photo_type, image_url )")
      .order("created_at", { ascending: false });

  // Buyer links are made by hand. Owner links are properties.owner_id (one owner per listing).
  const { data: buyerRows, error: buyerLinksError } =
    await supabase
      .from("listing_buyers")
      .select("property_id, created_at")
      .eq("contact_id", buyer.id);

  // Until 13_listing_buyers.sql has been run the table does not exist: the page still opens
  const buyerTableReady = !buyerLinksError;

  const ownerProperties = (properties ?? []).filter(
    (p) => p.owner_id !== null && Number(p.owner_id) === Number(buyer.id)
  );

  // Names of other owners, so the dropdown can say who already owns a listing
  const otherOwnerIds = [
    ...new Set(
      (properties ?? [])
        .map((p) => (p.owner_id === null ? null : Number(p.owner_id)))
        .filter((n): n is number => n !== null && n !== Number(buyer.id))
    ),
  ];
  const { data: ownerContacts } = otherOwnerIds.length
    ? await supabase.from("buyers").select("id, name").in("id", otherOwnerIds)
    : { data: [] as { id: number; name: string }[] };
  const ownerNames = new Map<number, string>(
    (ownerContacts ?? []).map((c) => [Number(c.id), String(c.name)])
  );

  const listingOptions = (properties ?? []).map((p) =>
    toOption(p, ownerNames, thumbUrlFor)
  );
  const links = mergeLinks(ownerProperties, buyerRows);
  const counts = countByRole(links);

    const isBuyer =
  buyer.is_buyer;


const isTenant =
  buyer.is_tenant;

  const MAX_TITLE_LENGTH = 15;

  const shortListingTitle =

    listingTitle

      ? listingTitle.length >
        MAX_TITLE_LENGTH

        ? listingTitle.substring(
            0,
            MAX_TITLE_LENGTH
          ) + "..."

        : listingTitle

      : "";

  return (

    <div className="max-w-6xl mx-auto p-6">

      <div className="bg-white rounded-lg shadow border overflow-hidden">

        {/* ================================= */}
        {/* HEADER */}
        {/* ================================= */}

        <div className="grid md:grid-cols-2">

          {/* LEFT */}

          <div className="p-8 border-b md:border-b-0 md:border-r">

            <h1 className="text-3xl font-bold text-black">

              {buyer.name}

            </h1>

            <p className="text-3xl font-bold text-green-600 mt-3">

              RM {Number(
                buyer.budget
              ).toLocaleString()}

            </p>

          </div>

          {/* RIGHT */}

          <div className="p-8">

            <h2 className="text-xl font-bold text-black mb-6">

              🔗 Linked Listings

            </h2>

            <div className="flex gap-8">

              <div>
                <p className="text-sm text-gray-500">Linked</p>
                <p className="text-3xl font-bold text-black">{counts.total}</p>
              </div>

              <div>
                <p className="text-sm text-gray-500">As Buyer</p>
                <p className="text-3xl font-bold text-blue-600">{counts.buyer}</p>
              </div>

              <div>
                <p className="text-sm text-gray-500">As Owner</p>
                <p className="text-3xl font-bold text-amber-700">{counts.owner}</p>
              </div>

            </div>

            <div className="pt-5">

              <a
                href="#link-listing"
                className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-5 py-3 font-semibold text-white transition hover:bg-blue-700"
              >
                ＋ Link a listing
              </a>

            </div>

          </div>

        </div>

        {/* ================================= */}
        {/* LINKED LISTINGS (made by hand) */}
        {/* ================================= */}

        <ContactListingLinks
          contactId={Number(buyer.id)}
          listings={listingOptions}
          links={links}
          buyerTableReady={buyerTableReady}
        />

        {/* ================================= */}
        {/* GENERAL INFORMATION */}
        {/* ================================= */}

        <div className="p-8">

          <h2 className="text-2xl font-bold mb-6">

            Contact Information

          </h2>

          <div className="grid md:grid-cols-2 gap-x-16 gap-y-6">

            <div>

              <p className="text-sm text-gray-500">

                Phone

              </p>

              <p className="text-lg font-semibold">

                {buyer.phone}

              </p>

            </div>

            <div>

              <p className="text-sm text-gray-500">

                Status

              </p>

              <p className="text-lg font-semibold">

                {buyer.status}

              </p>

            </div>

            <div>

              <p className="text-sm text-gray-500">

                Lead Source

              </p>

              <p className="text-lg font-semibold">

                {buyer.lead_source}

              </p>

            </div>

            <div>

              <p className="text-sm text-gray-500">

                Purpose

              </p>

              <p className="text-lg font-semibold">

                {buyer.purpose}

              </p>

            </div>

            <div>

              <p className="text-sm text-gray-500">

                Category

              </p>

              <p className="text-lg font-semibold">

                {buyer.category}

              </p>

            </div>

            <div>

              <p className="text-sm text-gray-500">

                Preferred Location

              </p>

              <p className="text-lg font-semibold">

                {buyer.preferred_location || "-"}

              </p>

            </div>

          </div>

        </div>

        {/* ================================= */}
        {/* BUYER REQUIREMENT */}
        {/* ================================= */}

        {isBuyer && (

<div className="border-t p-8">

          <h2 className="text-2xl font-bold mb-6">

            Buyer Requirement

          </h2>

          {buyer.category === "Residential" && (

            <div className="grid md:grid-cols-2 gap-6">

              <div>

                <p className="text-sm text-gray-500">
                  Property Type
                </p>

                <p className="text-lg font-semibold">
                  {buyer.residential_type || "-"}
                </p>

              </div>

              <div>

                <p className="text-sm text-gray-500">
                  Storey
                </p>

                <p className="text-lg font-semibold">
                  {buyer.residential_storey || "-"}
                </p>

              </div>

            </div>

          )}

          {buyer.category === "Commercial" && (

            <div className="grid md:grid-cols-2 gap-6">

              <div>

                <p className="text-sm text-gray-500">
                  Commercial Type
                </p>

                <p className="text-lg font-semibold">
                  {buyer.commercial_type || "-"}
                </p>

              </div>

            </div>

          )}

          {buyer.category === "Industrial" && (

            <div className="grid md:grid-cols-2 gap-6">

              <div>

                <p className="text-sm text-gray-500">
                  Property Type
                </p>

                <p className="text-lg font-semibold">
                  {buyer.industrial_property_type || "-"}
                </p>

              </div>

              <div>

                <p className="text-sm text-gray-500">
                  Industrial Zoning
                </p>

                <p className="text-lg font-semibold">
                  {buyer.industrial_zoning || "-"}
                </p>

              </div>

              <div>

                <p className="text-sm text-gray-500">
                  Land Size
                </p>

                <p className="text-lg font-semibold">
                  {buyer.industrial_land_size || "-"}
                </p>

              </div>

              <div>

                <p className="text-sm text-gray-500">
                  Built-up
                </p>

                <p className="text-lg font-semibold">
                  {buyer.industrial_built_up || "-"}
                </p>

              </div>

              <div>

                <p className="text-sm text-gray-500">
                  Ceiling Height
                </p>

                <p className="text-lg font-semibold">
                  {buyer.industrial_ceiling_height || "-"}
                </p>

              </div>

              <div>

                <p className="text-sm text-gray-500">
                  Power Supply
                </p>

                <p className="text-lg font-semibold">
                  {buyer.industrial_power_supply || "-"}
                </p>

              </div>

            </div>

          )}

          {buyer.category === "Land" && (

            <div className="grid md:grid-cols-2 gap-6">

              <div>

                <p className="text-sm text-gray-500">
                  Land Type
                </p>

                <p className="text-lg font-semibold">
                  {buyer.land_type || "-"}
                </p>

              </div>

              <div>

                <p className="text-sm text-gray-500">
                  Land Size
                </p>

                <p className="text-lg font-semibold">
                  {buyer.land_size || "-"}
                </p>

              </div>

            </div>

          )}

        </div>

        )}


        

        {/* ================================= */}
        {/* REMARKS */}
        {/* ================================= */}

        <div className="border-t p-8">

          <h2 className="text-2xl font-bold mb-4">

            Remarks

          </h2>

          <p className="whitespace-pre-wrap">

            {buyer.remarks || "-"}

          </p>

        </div>

        {/* ================================= */}
        {/* ACTION BUTTONS */}
        {/* ================================= */}

        <div className="border-t p-6">

          <div className="flex flex-wrap justify-end gap-3">

            <Link
              href={`/contacts/${buyer.id}/edit`}
              className="bg-yellow-500 hover:bg-yellow-600 text-white px-5 py-2 rounded"
            >
              ✏ Edit Contact
            </Link>

            {from === "listing" &&
              listingId && (

                <Link
                  href={`/listings/${listingId}`}
                  className="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 rounded"
                >
                  ← Back to {shortListingTitle}
                </Link>

              )}

            <Link
              href="/contacts"
              className="bg-gray-700 hover:bg-gray-800 text-white px-5 py-2 rounded"
            >
              📋 Back to Contacts
            </Link>

          </div>

        </div>

      </div>

    </div>

  );

}