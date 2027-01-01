"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import HeadlineIdeas from "@/components/ai/HeadlineIdeas";
import {
  LAND_TITLE_TYPES,
  LAND_TYPES,
  STATES,
  SUB_TYPES,
  TENURES,
  TITLE_TYPES,
  UNIT_TYPES,
  checkLocation,
  checkType,
  citiesOf,
  citiesWithTownship,
  hasLandTitle,
  hasUnitType,
  landArea,
  landTypeName,
  townshipsOf,
  typeOnIproperty,
} from "@/lib/iproperty/choices.mjs";

/*
| iProperty is the master: every choice below is iProperty's own word. An older saved value that iProperty does
| not have stays visible, marked, until it is changed.
*/
function ChoiceSelect({ label, value, options, onChange }: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full border rounded p-2 text-black"
    >
      <option value="">{label}</option>
      {options.map((name) => (
        <option key={name} value={name}>{name}</option>
      ))}
      {value && !options.includes(value) && (
        <option value={value}>{value} (not on iProperty)</option>
      )}
    </select>
  );
}

type Props = {
  mode: "create" | "edit";
  listing?: any;
  onCreated?: (propertyId: number, category: string) => void;
};

const inputClass = "w-full border rounded p-2 text-black";

export default function ListingForm({
  mode,
  listing,
  onCreated,
}: Props) {
  const [created, setCreated] = useState(false);

  const [title, setTitle] =
    useState(listing?.title ?? "");

  const [headline, setHeadline] =
    useState(
      listing?.headline ??
      ""
    );

  const [category, setCategory] =
    useState(
      listing?.category ??
      "Residential"
    );

  const [purpose, setPurpose] =
    useState(
      listing?.purpose ??
      "For Sale"
    );

  const [propertyType, setPropertyType] =
    useState(
      listing?.property_type ??
      ""
    );

  const [propertySubType, setPropertySubType] =
    useState(
      listing?.property_sub_type ??
      ""
    );

  const [price, setPrice] =
    useState(
      listing?.price?.toString() ??
      ""
    );

  const [status, setStatus] =
    useState(
      listing?.status ??
      "Available"
    );

  // Show on the public website (maxproperty.my). New listings start OFF.
  const [isPublic, setIsPublic] =
    useState<boolean>(
      listing?.is_public === true
    );

  const [listingAgent, setListingAgent] =
    useState(
      listing?.listing_agent ??
      ""
    );

  const [cobrokeAgentName, setCobrokeAgentName] =
    useState(
      listing?.cobroke_agent_name ??
      ""
    );

  const [address, setAddress] =
    useState(
      listing?.address ??
      ""
    );

  const [area, setArea] =
    useState(
      listing?.area ??
      ""
    );

  const [city, setCity] =
    useState(
      listing?.city ??
      ""
    );

  const [state, setState] =
    useState(
      listing?.state ??
      "Perak"
    );

  const [postalCode, setPostalCode] =
    useState(
      listing?.postal_code ??
      ""
    );

  /*
  | Remembered township -> city + postal code (table: township_lookup).
  | Learned from saved listings, so you only set each township once.
  */
  type TownshipRow = {
    township: string;
    label: string;
    city: string;
    postal_code: string;
  };

  const [townshipRows, setTownshipRows] =
    useState<TownshipRow[]>([]);

  useEffect(() => {
    let cancelled = false;

    supabase
      .from("township_lookup")
      .select("township, label, city, postal_code")
      .then(({ data }) => {
        if (cancelled || !data) return;

        setTownshipRows(
          data.map((r) => ({
            township: r.township,
            label: r.label || r.township,
            city: r.city ?? "",
            postal_code: r.postal_code,
          }))
        );
      });

    return () => {
      cancelled = true;
    };
  }, []);

  /*
  | Same township name can exist in different cities with different
  | postcodes, so remembered rows are matched on township AND city.
  */
  function applyTownshipMemory(
    township: string,
    currentCity: string
  ) {
    const matches = townshipRows.filter(
      (r) =>
        r.township === township.trim().toLowerCase()
    );

    if (matches.length === 0) return;

    const sameCity = matches.find(
      (r) =>
        currentCity &&
        r.city.toLowerCase() === currentCity.toLowerCase()
    );

    if (sameCity) {
      setPostalCode(sameCity.postal_code);
      return;
    }

    if (matches.length === 1) setPostalCode(matches[0].postal_code);
  }

  // What iProperty says about the state, city and township as they stand now.
  const townships: string[] | null = townshipsOf(state, city);
  const place = checkLocation({ state, city, area });
  const placeChanged =
    mode === "create" ||
    state !== (listing?.state ?? "") ||
    city !== (listing?.city ?? "") ||
    area !== (listing?.area ?? "");

  function handleStateChange(value: string) {
    setState(value);
    if (city && !citiesOf(value).includes(city)) setCity("");
  }

  function handleTownshipChange(value: string) {
    const exact = (townships ?? []).find(
      (name) => name.toLowerCase() === value.trim().toLowerCase()
    );
    const next = exact ?? value;
    setArea(next);
    let inCity = city;
    if (!city && !citiesOf(state).includes(next)) {
      const homes = citiesWithTownship(state, next);
      if (homes.length === 1) {
        inCity = homes[0];
        setCity(inCity);
      }
    }
    applyTownshipMemory(next, inCity);
  }

  function handleCityChange(value: string) {
    setCity(value);
    if (area.trim()) applyTownshipMemory(area, value);
  }

  function applyFix(fix: { city?: string; area?: string }) {
    if (fix.area !== undefined) setArea(fix.area);
    if (fix.city) {
      setCity(fix.city);
      applyTownshipMemory(fix.area ?? area, fix.city);
    }
  }

  const [landSize, setLandSize] =
    useState(
      listing?.land_size ??
      ""
    );

  const [builtUp, setBuiltUp] =
    useState(
      listing?.built_up ??
      ""
    );

  const [tenure, setTenure] =
    useState(
      listing?.tenure ??
      ""
    );

  const [titleType, setTitleType] =
    useState(
      listing?.title_type ??
      ""
    );

  const [facing, setFacing] =
    useState(
      listing?.facing ??
      ""
    );

  const [unitType, setUnitType] =
    useState(
      listing?.unit_type ??
      ""
    );

  const [furnishing, setFurnishing] =
    useState(
      listing?.furnishing ??
      ""
    );

  const [condition, setCondition] =
    useState(
      listing?.condition ??
      ""
    );

  const [electricityPhase, setElectricityPhase] =
    useState(
      listing?.electricity_phase ??
      ""
    );

  const [parkingSpaces, setParkingSpaces] =
    useState(
      listing?.parking_spaces?.toString() ??
      ""
    );

  const [bedrooms, setBedrooms] =
    useState(
      listing?.bedrooms?.toString() ??
      ""
    );

  const [bathrooms, setBathrooms] =
    useState(
      listing?.bathrooms?.toString() ??
      ""
    );

  const [description, setDescription] =
    useState(
      listing?.description ??
      ""
    );

  const [highlights, setHighlights] =
    useState(
      Array.isArray(
        listing?.highlights
      )
        ? listing.highlights.join(
            "\n"
          )
        : ""
    );

  const [residentialStorey, setResidentialStorey] =
    useState(
      listing?.residential_storey ??
      ""
    );

  const [industrialZoning, setIndustrialZoning] =
    useState(
      listing?.industrial_zoning ??
      ""
    );

  const [industrialCeilingHeight, setIndustrialCeilingHeight] =
    useState(
      listing?.industrial_ceiling_height ??
      ""
    );

  const [industrialPowerSupply, setIndustrialPowerSupply] =
    useState(
      listing?.industrial_power_supply ??
      ""
    );

  const [landType, setLandType] =
    useState(
      landTypeName(listing?.land_type)
    );

  // iProperty asks for a "Land title type" on land listings (Bungalow, Commercial and Industrial Land here).
  const [landTitleType, setLandTitleType] = useState<string>(
    listing?.category !== "Land" ? listing?.land_type ?? "" : ""
  );
  const shownType = typeOnIproperty({
    category,
    property_type: propertyType,
    property_sub_type: propertySubType,
    land_type: landTitleType,
  });
  const withUnitType = category !== "Land" && hasUnitType(propertySubType);
  const subTypes: string[] =
    (SUB_TYPES[category as keyof typeof SUB_TYPES] as Record<string, string[]> | undefined)?.[propertyType] ?? [];
  const typeProblems: string[] = checkType({
    category,
    property_type: propertyType,
    property_sub_type: propertySubType,
    unit_type: unitType,
    land_type: landType,
    tenure,
    title_type: titleType,
  });
  const withLandTitle = category !== "Land" && hasLandTitle(propertySubType);


  /*
  |--------------------------------------------------------------------------
  | SUBMIT
  |--------------------------------------------------------------------------
  */

  async function handleSubmit(
    e: React.FormEvent
  ) {
    e.preventDefault();

    if (!title.trim()) {
      alert(
        "Please enter listing name."
      );
      return;
    }

    if (!price) {
      alert(
        "Please enter price."
      );
      return;
    }

    // A location iProperty does not have cannot be saved as new; an older one can stay while other things change.
    if (placeChanged && !place.ok) {
      alert(
        `${place.problems.join(" ")} iProperty must have the same location.`
      );
      return;
    }

    const payload = {
      title:
        title.trim(),

      headline:
        headline.trim() ||
        null,

      category,

      purpose,

      price:
        Number(price),

      status,

      is_public:
        isPublic,

      listing_agent:
        listingAgent ||
        null,

      cobroke_agent_name:
        listingAgent ===
        "Cobroke Agent"
          ? cobrokeAgentName.trim() ||
            null
          : null,

      address:
        address.trim() ||
        null,

      area:
        area.trim(),

      city:
        city.trim() ||
        null,

      state:
        state.trim(),

      postal_code:
        postalCode.trim() ||
        null,

      /*
      |--------------------------------------------------------------------------
      | LAND SIZE
      |--------------------------------------------------------------------------
      |
      | Commercial does not use Land Size.
      |
      */

      land_size:
        category ===
          "Commercial" &&
        !withLandTitle
          ? null
          : landSize.trim() ||
            null,

      /*
      |--------------------------------------------------------------------------
      | BUILT-UP
      |--------------------------------------------------------------------------
      */

      built_up:
        builtUp.trim() ||
        null,

      tenure:
        tenure ||
        null,

      title_type:
        titleType ||
        null,

      facing:
        facing ||
        null,

      unit_type:
        (withUnitType && unitType.trim()) ||
        null,

      /*
      |--------------------------------------------------------------------------
      | FURNISHING
      |--------------------------------------------------------------------------
      |
      | Residential only.
      |
      */

      furnishing:
        category ===
        "Residential"
          ? furnishing ||
            null
          : null,

      /*
      |--------------------------------------------------------------------------
      | PARKING
      |--------------------------------------------------------------------------
      |
      | Residential + Industrial.
      | Commercial does not use Parking.
      |
      */

      parking_spaces:
        category ===
          "Residential" ||
        category ===
          "Industrial"
          ? parkingSpaces
            ? Number(
                parkingSpaces
              )
            : null
          : null,

      /*
      |--------------------------------------------------------------------------
      | BEDROOMS
      |--------------------------------------------------------------------------
      |
      | Residential only.
      |
      */

      bedrooms:
        category ===
        "Residential"
          ? bedrooms
            ? Number(
                bedrooms
              )
            : null
          : null,

      /*
      |--------------------------------------------------------------------------
      | BATHROOMS
      |--------------------------------------------------------------------------
      |
      | Residential / Commercial / Industrial.
      |
      */

      bathrooms:
        bathrooms
          ? Number(
              bathrooms
            )
          : null,

      /*
      |--------------------------------------------------------------------------
      | CONDITION
      |--------------------------------------------------------------------------
      |
      | Commercial + Industrial.
      |
      */

      condition:
        category ===
          "Commercial" ||
        category ===
          "Industrial"
          ? condition ||
            null
          : null,

      /*
      |--------------------------------------------------------------------------
      | ELECTRICITY PHASE
      |--------------------------------------------------------------------------
      |
      | Commercial + Industrial.
      |
      */

      electricity_phase:
        category ===
          "Commercial" ||
        category ===
          "Industrial"
          ? electricityPhase ||
            null
          : null,

      description:
        description.trim() ||
        null,

      highlights:
        highlights
          ? highlights
              .split("\n")
              .map(
                (
                  item: string
                ) =>
                  item.trim()
              )
              .filter(Boolean)
          : [],

      property_type:
        propertyType ||
        null,

      property_sub_type:
        propertySubType ||
        null,

      /*
      |--------------------------------------------------------------------------
      | RESIDENTIAL LEGACY DATA
      |--------------------------------------------------------------------------
      */

      residential_type:
        category ===
        "Residential"
          ? propertyType ===
            "Bungalow / Villa"
            ? "Bungalow"
            : propertyType ===
              "Semi-Detached House"
              ? "Semi-D"
              : propertyType ===
                "Terrace / Link House"
                ? "Terrace"
                : propertyType ===
                  "Condominium"
                  ? "Condominium"
                  : null
          : null,

      residential_storey:
        category ===
        "Residential"
          ? residentialStorey ||
            null
          : null,

      /*
      |--------------------------------------------------------------------------
      | COMMERCIAL LEGACY DATA
      |--------------------------------------------------------------------------
      */

      commercial_type:
        category ===
        "Commercial"
          ? propertySubType ===
              "Shop" ||
            propertySubType ===
              "Shop / Office"
            ? "Shoplot"
            : propertySubType ===
              "Office"
              ? "Office"
              : propertySubType ===
                  "Retail Space" ||
                propertySubType ===
                  "Retail Office"
                ? "Retail"
                : null
          : null,

      /*
      |--------------------------------------------------------------------------
      | INDUSTRIAL
      |--------------------------------------------------------------------------
      */

      industrial_property_type:
        category ===
        "Industrial"
          ? propertySubType ===
              "Semi-D factory"
            ? "Semi-Detached Factory"
            : propertySubType ===
                "Cluster factory"
              ? "Cluster Factory"
              : propertySubType ===
                  "Detached factory"
                ? "Detached Factory"
                : propertySubType ===
                    "Terrace factory"
                  ? "Terrace Factory"
                  : propertySubType ||
                    null
          : null,

      industrial_zoning:
        category ===
        "Industrial"
          ? industrialZoning ||
            null
          : null,

      industrial_ceiling_height:
        category ===
        "Industrial"
          ? industrialCeilingHeight.trim() ||
            null
          : null,

      /*
      |--------------------------------------------------------------------------
      | POWER SUPPLY
      |--------------------------------------------------------------------------
      |
      | Commercial + Industrial.
      |
      */

      industrial_power_supply:
        category ===
          "Commercial" ||
        category ===
          "Industrial"
          ? industrialPowerSupply.trim() ||
            null
          : null,

      land_type:
        category ===
        "Land"
          ? landType ||
            null
          : withLandTitle
            ? shownType.landTitle ||
              null
            : null,
    };


    /*
    | Remember township -> city + postal code for next time.
    */
    async function rememberTownship() {
      const t = area.trim();
      const pc = postalCode.trim();

      if (!t || !pc) return;

      await supabase.from("township_lookup").upsert(
        {
          township: t.toLowerCase(),
          label: t,
          state: state.trim() || null,
          city: city.trim(),
          postal_code: pc,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "township,city" }
      );
    }

    /*
    |--------------------------------------------------------------------------
    | CREATE
    |--------------------------------------------------------------------------
    */

    if (
      mode ===
      "create"
    ) {
      const {
        data,
        error,
      } = await supabase
        .from(
          "properties"
        )
        .insert([
          payload,
        ])
        .select()
        .single();

      if (error) {
        alert(
          error.message
        );
        return;
      }

      await rememberTownship();

      alert(
        "Listing added successfully."
      );

      setCreated(
        true
      );

      onCreated?.(
        data.id,
        category
      );

      return;
    }

    /*
    |--------------------------------------------------------------------------
    | UPDATE
    |--------------------------------------------------------------------------
    */

    const {
      error,
    } = await supabase
      .from(
        "properties"
      )
      .update(
        payload
      )
      .eq(
        "id",
        listing.id
      );

    if (error) {
      alert(
        error.message
      );
      return;
    }

    await rememberTownship();

    alert(
      "Listing updated successfully."
    );

    window.location.href =
      `/listings/${listing.id}`;
  }

  return (
    <div className="bg-white rounded-lg shadow p-6">

      <h2 className="text-2xl font-semibold text-black mb-6">
        {mode ===
        "create"
          ? "Add Listing"
          : "Edit Listing"}
      </h2>

      <form
        onSubmit={
          handleSubmit
        }
        className="space-y-4"
      >

        {/* ================================================================ */}
        {/* BASIC INFORMATION */}
        {/* ================================================================ */}

        <h3 className="text-lg font-semibold text-black">
          Basic information
        </h3>

        <label className="block text-sm font-medium text-black">
          Listing Name
          <span className="font-normal text-gray-600"> (goes to Property name on iProperty)</span>
          <input
            type="text"
            placeholder="Listing Name"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={`mt-1 font-normal ${inputClass}`}
          />
        </label>

        <label className="block text-sm font-medium text-black">
          iProperty Headline
          <span className="font-normal text-gray-600"> (goes to Headline on iProperty, maximum 70 characters)</span>
          <input
            type="text"
            placeholder="A short sentence about the best points"
            maxLength={70}
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
            className={`mt-1 font-normal ${inputClass}`}
          />
        </label>

        <HeadlineIdeas
          value={headline}
          onPick={setHeadline}
          listing={{
            title,
            category,
            purpose,
            property_type: propertyType,
            property_sub_type: propertySubType,
            unit_type: unitType,
            land_type: category === "Land" ? landType : "",
            area,
            city,
            state,
            tenure,
            title_type: titleType,
            land_size: landSize,
            built_up: builtUp,
            bedrooms: category === "Residential" ? bedrooms : "",
            bathrooms,
            furnishing: category === "Residential" ? furnishing : "",
            parking_spaces: parkingSpaces,
            facing,
            condition: category === "Commercial" || category === "Industrial" ? condition : "",
            highlights,
            description,
          }}
        />

        {headline.trim() && headline.trim() === title.trim() ? (
          <p role="status" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            The headline is the same as the listing name, so iProperty will show the same words twice. Write a different headline.
          </p>
        ) : null}

        {/* ================================================================ */}
        {/* CATEGORY */}
        {/* ================================================================ */}

        <select
          value={category}
          onChange={(e) => {

            const nextCategory =
              e.target.value;

            setCategory(
              nextCategory
            );

            setPropertyType(
              nextCategory ===
              "Commercial"
                ? "Commercial"
                : nextCategory ===
                  "Industrial"
                  ? "Industrial"
                  : ""
            );

            setPropertySubType(
              ""
            );

            setUnitType(
              ""
            );

            if (
              nextCategory !==
              "Residential"
            ) {
              setResidentialStorey(
                ""
              );

              setFurnishing(
                ""
              );

              setBedrooms(
                ""
              );
            }

            if (
              nextCategory !==
              "Industrial"
            ) {
              setIndustrialZoning(
                ""
              );

              setIndustrialCeilingHeight(
                ""
              );
            }

            if (
              nextCategory !==
                "Commercial" &&
              nextCategory !==
                "Industrial"
            ) {
              setCondition(
                ""
              );

              setElectricityPhase(
                ""
              );

              setIndustrialPowerSupply(
                ""
              );
            }

            if (
              nextCategory ===
              "Commercial"
            ) {
              setLandSize(
                ""
              );

              setParkingSpaces(
                ""
              );
            }
          }}
          className={
            inputClass
          }
        >
          <option>
            Residential
          </option>

          <option>
            Commercial
          </option>

          <option>
            Industrial
          </option>

          <option>
            Land
          </option>
        </select>

        {/* ================================================================ */}
        {/* PURPOSE */}
        {/* ================================================================ */}

        <select
          value={purpose}
          onChange={(e) =>
            setPurpose(
              e.target.value
            )
          }
          className={
            inputClass
          }
        >
          <option>
            For Sale
          </option>

          <option>
            For Rent
          </option>
        </select>

        {/* ================================================================ */}
        {/* PRICE */}
        {/* ================================================================ */}

        <input
          type="number"
          min="0"
          placeholder="Price (RM)"
          value={price}
          onChange={(e) =>
            setPrice(
              e.target.value
            )
          }
          className={
            inputClass
          }
        />

        {/* ================================================================ */}
        {/* STATUS */}
        {/* ================================================================ */}

        <select
          value={status}
          onChange={(e) =>
            setStatus(
              e.target.value
            )
          }
          className={
            inputClass
          }
        >
          <option>
            Available
          </option>

          <option>
            Booked
          </option>

          <option>
            Sold
          </option>

          <option>
            Rented
          </option>

          <option>
            Inactive
          </option>
        </select>

        {/* PUBLIC WEBSITE */}
        <label className="flex items-start gap-3 rounded border bg-white p-3 text-black">
          <input
            type="checkbox"
            checked={isPublic}
            onChange={(e) =>
              setIsPublic(
                e.target.checked
              )
            }
            className="mt-1 h-5 w-5"
          />
          <span>
            <span className="block font-medium">
              Show on public website
            </span>
            <span className="block text-sm text-slate-600">
              Visitors see the photos, price, area, details and description
              (not the exact address or any owner or agent details). Only
              shown while the status is Available or Booked.
            </span>
          </span>
        </label>

        {/* ================================================================ */}
        {/* LISTING AGENT */}
        {/* ================================================================ */}

        <select
          value={
            listingAgent
          }
          onChange={(e) => {

            setListingAgent(
              e.target.value
            );

            if (
              e.target.value !==
              "Cobroke Agent"
            ) {
              setCobrokeAgentName(
                ""
              );
            }
          }}
          className={
            inputClass
          }
        >
          <option value="">
            Select Listing Agent
          </option>

          <option value="Max">
            Max
          </option>

          <option value="Cobroke Agent">
            Cobroke Agent
          </option>
        </select>

        {listingAgent ===
          "Cobroke Agent" && (

          <input
            type="text"
            placeholder="Cobroke Agent Name"
            value={
              cobrokeAgentName
            }
            onChange={(e) =>
              setCobrokeAgentName(
                e.target.value
              )
            }
            className={
              inputClass
            }
          />

        )}

        {/* ================================================================ */}
        {/* LOCATION */}
        {/* ================================================================ */}

        <h3 className="pt-4 text-lg font-semibold text-black">
          Location
        </h3>

        <ChoiceSelect label="State" value={state} options={STATES} onChange={handleStateChange} />

        <ChoiceSelect
          label={state ? "City" : "City (pick state first)"}
          value={city}
          options={citiesOf(state)}
          onChange={handleCityChange}
        />

        {/* ================================================================ */}
        {/* TOWNSHIP */}
        {/* ================================================================ */}

        <input
          type="text"
          list="township-options"
          aria-label="Township"
          placeholder={
            !city
              ? "Township (pick city first)"
              : townships?.length === 0
                ? `iProperty has no townships for ${city}`
                : "Township (type to search, then pick)"
          }
          value={area}
          onChange={(e) => handleTownshipChange(e.target.value)}
          className={inputClass}
          autoComplete="off"
        />

        <datalist id="township-options">
          {(townships ?? []).map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>

        {(city || area.trim()) && !place.ok && (
          <div role="status" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            {place.problems.join(" ")}
            {place.fix && (
              <button
                type="button"
                onClick={() => applyFix(place.fix!)}
                className="ml-2 rounded bg-amber-700 px-3 py-1 font-medium text-white"
              >
                Use {place.fix.area || place.fix.city}
              </button>
            )}
          </div>
        )}

        {place.ok && place.unread && area.trim() && (
          <p className="text-sm text-slate-600">
            {state}&apos;s townships are not in the CRM yet. Type it exactly as iProperty writes it; Becky stops if it is different.
          </p>
        )}

        {place.ok && city && !area.trim() && (
          <p className="text-sm text-slate-600">
            With no township, iProperty will show &quot;My listing is not in any township&quot;.
          </p>
        )}

        {/* ================================================================ */}
        {/* ADDRESS */}
        {/* ================================================================ */}

        <input
          type="text"
          placeholder="Address"
          value={address}
          onChange={(e) =>
            setAddress(
              e.target.value
            )
          }
          className={
            inputClass
          }
        />

        <input
          type="text"
          placeholder="Postal Code"
          value={postalCode}
          onChange={(e) =>
            setPostalCode(
              e.target.value
            )
          }
          className={
            inputClass
          }
        />

        {/* ================================================================ */}
        {/* PROPERTY DETAILS */}
        {/* ================================================================ */}

        <h3 className="pt-4 text-lg font-semibold text-black">
          Property details
        </h3>

        <h4 className="pt-2 font-medium text-black">
          Property classification
        </h4>

        {/* ================================================================ */}
        {/* TYPE, SUB TYPE AND UNIT TYPE */}
        {/* ================================================================ */}

        {category !== "Land" && (
          <>
            <ChoiceSelect
              label="Property Type"
              value={propertyType}
              options={Object.keys(SUB_TYPES[category as keyof typeof SUB_TYPES] ?? {})}
              onChange={(value) => {
                setPropertyType(value);
                setPropertySubType("");
              }}
            />

            {propertyType === "Condominium" ? (
              <p className="text-sm text-slate-600">
                iProperty takes a condominium from its building name, so Becky cannot post it yet.
              </p>
            ) : (
              propertyType && (
                <ChoiceSelect
                  label="Property Sub Type"
                  value={propertySubType}
                  options={subTypes}
                  onChange={(value) => {
                    setPropertySubType(value);
                    setLandTitleType("");
                    if (!hasUnitType(value)) setUnitType("");
                  }}
                />
              )
            )}

            {withUnitType && (
              <ChoiceSelect label="Property Unit Type" value={unitType} options={UNIT_TYPES} onChange={setUnitType} />
            )}
          </>
        )}

        {/* ================================================================ */}
        {/* INDUSTRIAL CLASSIFICATION */}
        {/* ================================================================ */}

        {category === "Industrial" && (
          <>
            <select
              value={
                industrialZoning
              }
              onChange={(e) =>
                setIndustrialZoning(
                  e.target.value
                )
              }
              className={
                inputClass
              }
            >
              <option value="">
                Industrial Zoning
              </option>

              <option>
                Light Industrial
              </option>

              <option>
                Medium Industrial
              </option>

              <option>
                Heavy Industrial
              </option>

              <option>
                Other
              </option>
            </select>

            <input
              type="text"
              placeholder="Ceiling Height (ft)"
              value={
                industrialCeilingHeight
              }
              onChange={(e) =>
                setIndustrialCeilingHeight(
                  e.target.value
                )
              }
              className={
                inputClass
              }
            />

            <input
              type="text"
              placeholder="Power Supply (Amp)"
              value={
                industrialPowerSupply
              }
              onChange={(e) =>
                setIndustrialPowerSupply(
                  e.target.value
                )
              }
              className={
                inputClass
              }
            />
          </>
        )}

        {/* ================================================================ */}
        {/* LAND CLASSIFICATION */}
        {/* ================================================================ */}

        {withLandTitle && (
          <ChoiceSelect
            label="Land Title Type"
            value={shownType.landTitle}
            options={LAND_TITLE_TYPES}
            onChange={setLandTitleType}
          />
        )}

        {category === "Land" && (
          <ChoiceSelect label="Land Type" value={landType} options={LAND_TYPES} onChange={setLandType} />
        )}

        {/* ================================================================ */}
        {/* SIZE AND LAYOUT */}
        {/* ================================================================ */}

        <h4 className="pt-2 font-medium text-black">
          Size and layout
        </h4>

        {/* RESIDENTIAL */}
        {category ===
          "Residential" && (
          <>

            <input
              type="text"
              placeholder="Land Size (e.g. 20 x 65 ft or 1,400 sqft)"
              value={
                landSize
              }
              onChange={(e) =>
                setLandSize(
                  e.target.value
                )
              }
              className={
                inputClass
              }
            />

            <input
              type="text"
              placeholder="Built-up (e.g. 2,000 sqft)"
              value={
                builtUp
              }
              onChange={(e) =>
                setBuiltUp(
                  e.target.value
                )
              }
              className={
                inputClass
              }
            />

            <input
              type="number"
              min="0"
              placeholder="Bedrooms"
              value={
                bedrooms
              }
              onChange={(e) =>
                setBedrooms(
                  e.target.value
                )
              }
              className={
                inputClass
              }
            />

            <input
              type="number"
              min="0"
              placeholder="Bathrooms"
              value={
                bathrooms
              }
              onChange={(e) =>
                setBathrooms(
                  e.target.value
                )
              }
              className={
                inputClass
              }
            />

            <input
              type="number"
              min="0"
              placeholder="Parking Spaces"
              value={
                parkingSpaces
              }
              onChange={(e) =>
                setParkingSpaces(
                  e.target.value
                )
              }
              className={
                inputClass
              }
            />

          </>
        )}

        {/* COMMERCIAL */}
        {category ===
          "Commercial" && (
          <>
            {withLandTitle && (
              <input
                type="text"
                placeholder="Land Size (e.g. 2 acres or 8,000 sqft)"
                value={landSize}
                onChange={(e) => setLandSize(e.target.value)}
                className={inputClass}
              />
            )}

            <input
              type="text"
              placeholder="Built-up (e.g. 2,000 sqft)"
              value={
                builtUp
              }
              onChange={(e) =>
                setBuiltUp(
                  e.target.value
                )
              }
              className={
                inputClass
              }
            />

            <input
              type="number"
              min="0"
              placeholder="Bathrooms"
              value={
                bathrooms
              }
              onChange={(e) =>
                setBathrooms(
                  e.target.value
                )
              }
              className={
                inputClass
              }
            />

          </>
        )}

        {/* INDUSTRIAL */}
        {category ===
          "Industrial" && (
          <>

            <input
              type="text"
              placeholder="Land Size (e.g. 20 x 65 ft or 1,400 sqft)"
              value={
                landSize
              }
              onChange={(e) =>
                setLandSize(
                  e.target.value
                )
              }
              className={
                inputClass
              }
            />

            <input
              type="text"
              placeholder="Built-up (e.g. 2,000 sqft)"
              value={
                builtUp
              }
              onChange={(e) =>
                setBuiltUp(
                  e.target.value
                )
              }
              className={
                inputClass
              }
            />

            <input
              type="number"
              min="0"
              placeholder="Bathrooms"
              value={
                bathrooms
              }
              onChange={(e) =>
                setBathrooms(
                  e.target.value
                )
              }
              className={
                inputClass
              }
            />

            <input
              type="number"
              min="0"
              placeholder="Parking Spaces"
              value={
                parkingSpaces
              }
              onChange={(e) =>
                setParkingSpaces(
                  e.target.value
                )
              }
              className={
                inputClass
              }
            />

          </>
        )}

        {/* LAND */}
        {category ===
          "Land" && (
          <input
            type="text"
            placeholder="Land Size (e.g. 7.96 acres or 20,000 sqft)"
            value={
              landSize
            }
            onChange={(e) =>
              setLandSize(
                e.target.value
              )
            }
            className={
              inputClass
            }
          />
        )}

        {/* ================================================================ */}
        {/* CONDITION */}
        {/* ================================================================ */}

        <h4 className="pt-2 font-medium text-black">
          Condition and ownership
        </h4>

        {/* RESIDENTIAL FURNISHING */}
        {category ===
          "Residential" && (

          <select
            value={
              furnishing
            }
            onChange={(e) =>
              setFurnishing(
                e.target.value
              )
            }
            className={
              inputClass
            }
          >
            <option value="">
              Furnishing
            </option>

            <option value="fully_furnished">
              Fully Furnished
            </option>

            <option value="partially_furnished">
              Partially Furnished
            </option>

            <option value="unfurnished">
              Unfurnished
            </option>

          </select>

        )}

        {/* COMMERCIAL / INDUSTRIAL */}
        {(category ===
          "Commercial" ||
          category ===
            "Industrial") && (
          <>

            <select
              value={
                condition
              }
              onChange={(e) =>
                setCondition(
                  e.target.value
                )
              }
              className={
                inputClass
              }
            >
              <option value="">
                Condition
              </option>

              <option>
                Bare
              </option>

              <option>
                Partially fitted
              </option>

              <option>
                Fully fitted
              </option>
            </select>

            <select
              value={
                electricityPhase
              }
              onChange={(e) =>
                setElectricityPhase(
                  e.target.value
                )
              }
              className={
                inputClass
              }
            >
              <option value="">
                Electricity Phase
              </option>

              <option>
                1 Phase
              </option>

              <option>
                3 Phase
              </option>

              <option>
                Prefer not to say
              </option>
            </select>

            <input
              type="text"
              placeholder="Electricity Supply (Amp)"
              value={
                industrialPowerSupply
              }
              onChange={(e) =>
                setIndustrialPowerSupply(
                  e.target.value
                )
              }
              className={
                inputClass
              }
            />

          </>
        )}

        {/* ================================================================ */}
        {/* FACING */}
        {/* ================================================================ */}

        <select
          value={
            facing
          }
          onChange={(e) =>
            setFacing(
              e.target.value
            )
          }
          className={
            inputClass
          }
        >
          <option value="">
            Facing
          </option>

          <option>
            North
          </option>

          <option>
            South
          </option>

          <option>
            East
          </option>

          <option>
            West
          </option>

          <option>
            North East
          </option>

          <option>
            North West
          </option>

          <option>
            South East
          </option>

          <option>
            South West
          </option>
        </select>

        {/* ================================================================ */}
        {/* TENURE */}
        {/* ================================================================ */}

        <ChoiceSelect label="Tenure" value={tenure} options={TENURES} onChange={setTenure} />

        {/* ================================================================ */}
        {/* TITLE TYPE */}
        {/* ================================================================ */}

        <ChoiceSelect label="Title Type" value={titleType} options={TITLE_TYPES} onChange={setTitleType} />

        {(category === "Land" || withLandTitle) && landArea(landSize)?.problem && (
          <p role="status" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            {landArea(landSize)?.problem}
          </p>
        )}

        {typeProblems.length > 0 && (
          <p role="status" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            {typeProblems.join(" ")} Pick one of iProperty&apos;s choices.
          </p>
        )}

        {/* ================================================================ */}
        {/* DESCRIPTION */}
        {/* ================================================================ */}

        <h3 className="pt-4 text-lg font-semibold text-black">
          Description
        </h3>

        <textarea
          rows={5}
          placeholder="Description"
          value={
            description
          }
          onChange={(e) =>
            setDescription(
              e.target.value
            )
          }
          className={
            inputClass
          }
        />

        <textarea
          rows={5}
          placeholder="Property Highlights — one highlight per line"
          value={
            highlights
          }
          onChange={(e) =>
            setHighlights(
              e.target.value
            )
          }
          className={
            inputClass
          }
        />

        {/* ================================================================ */}
        {/* ACTIONS */}
        {/* ================================================================ */}

        <div className="flex gap-3">

          <button
            type="submit"
            disabled={
              created
            }
            className="bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 text-white px-5 py-2 rounded"
          >
            {mode ===
            "create"
              ? created
                ? "Listing Saved"
                : "Save Listing"
              : "Update Listing"}
          </button>

          <button
            type="button"
            onClick={() => {
              window.location.href =
                "/listings";
            }}
            className="bg-gray-600 hover:bg-gray-700 text-white px-5 py-2 rounded"
          >
            Cancel
          </button>

        </div>

      </form>

    </div>
  );
}