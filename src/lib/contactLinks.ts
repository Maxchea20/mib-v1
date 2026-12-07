/*
|--------------------------------------------------------------------------
| CONTACT <-> LISTING LINKS (pure logic, unit-tested)
|--------------------------------------------------------------------------
|
| A contact is linked to a listing BY HAND, as a Buyer or as the Owner.
|
|   Owner  -> properties.owner_id   (already the one place MIB keeps a listing's owner;
|                                    a listing has at most ONE owner)
|   Buyer  -> listing_buyers table  (many buyers per listing, many listings per buyer)
|
| A contact is never both Buyer and Owner of the SAME listing. The contact page shows
| both kinds in one list. This file only decides what is allowed and which steps to run;
| the API route runs the steps against the database.
|
*/

export type LinkRole = "buyer" | "owner";

export type LinkedListing = {
  propertyId: number;
  role: LinkRole;
  /** When the buyer link was made (owner links have no date: the owner is a property of the listing). */
  linkedAt: string | null;
};

/** The listing's current state, as read from the database just before the change. */
export type LinkState = {
  contactId: number;
  /** properties.owner_id of the listing (null = no owner yet). */
  ownerId: number | null;
  /** Name of that owner, for the message when someone else is already the owner. */
  ownerName?: string | null;
  /** Is this contact already linked to the listing as a buyer? */
  isBuyer: boolean;
};

export type Step =
  | { kind: "addBuyer" }
  | { kind: "removeBuyer" }
  | { kind: "setOwner" }
  | { kind: "clearOwner" };

export type Plan = { ok: true; steps: Step[] } | { ok: false; status: number; error: string };

const no = (error: string, status = 409): Plan => ({ ok: false, status, error });

const hasOtherOwner = (s: LinkState) => s.ownerId !== null && s.ownerId !== s.contactId;
const otherOwner = (s: LinkState) => (s.ownerName ? `${s.ownerName} is` : "Another contact is");

/** Link a contact to a listing for the first time. */
export function planLink(role: LinkRole, s: LinkState): Plan {
  const isOwner = s.ownerId === s.contactId;
  if (isOwner || s.isBuyer) {
    return no(`This contact is already linked to this listing as the ${isOwner ? "Owner" : "Buyer"}. Use "Change" to switch the role.`);
  }
  if (role === "buyer") return { ok: true, steps: [{ kind: "addBuyer" }] };
  if (hasOtherOwner(s)) return no(`${otherOwner(s)} already the Owner of this listing. A listing has one owner: remove that link first.`);
  return { ok: true, steps: [{ kind: "setOwner" }] };
}

/** Switch an existing link to the other role. */
export function planChange(role: LinkRole, s: LinkState): Plan {
  const isOwner = s.ownerId === s.contactId;
  if (role === "owner") {
    if (isOwner) return no("This contact is already the Owner of this listing.");
    if (!s.isBuyer) return no("This contact is not linked to this listing.", 404);
    if (hasOtherOwner(s)) return no(`${otherOwner(s)} already the Owner of this listing. A listing has one owner: remove that link first.`);
    // new link first, old link second: if the second step fails we undo the first
    return { ok: true, steps: [{ kind: "setOwner" }, { kind: "removeBuyer" }] };
  }
  if (s.isBuyer) return no("This contact is already a Buyer of this listing.");
  if (!isOwner) return no("This contact is not linked to this listing.", 404);
  return { ok: true, steps: [{ kind: "addBuyer" }, { kind: "clearOwner" }] };
}

/** Remove a link. Only the link goes: never the listing or the contact. */
export function planRemove(s: LinkState): Plan {
  const steps: Step[] = [];
  if (s.isBuyer) steps.push({ kind: "removeBuyer" });
  if (s.ownerId === s.contactId) steps.push({ kind: "clearOwner" });
  return steps.length ? { ok: true, steps } : no("This contact is not linked to this listing.", 404);
}

/** The step that undoes a finished step (used if a later step of the same change fails). */
export function undoOf(step: Step): Step {
  switch (step.kind) {
    case "addBuyer": return { kind: "removeBuyer" };
    case "removeBuyer": return { kind: "addBuyer" };
    case "setOwner": return { kind: "clearOwner" };
    case "clearOwner": return { kind: "setOwner" };
  }
}

/* ------------------------------------------------------------ for the page */

type OwnerRow = { id: number | string };
type BuyerRow = { property_id: number | string; created_at?: string | null };

/** One list for the page: the buyer links (newest first), then the listings this contact owns. */
export function mergeLinks(ownerProperties: OwnerRow[] | null | undefined, buyerRows: BuyerRow[] | null | undefined): LinkedListing[] {
  const seen = new Set<number>();
  const out: LinkedListing[] = [];
  const owners = (ownerProperties ?? []).map((p) => Number(p.id)).filter((n) => Number.isSafeInteger(n));
  const ownerSet = new Set(owners);
  const buyers = [...(buyerRows ?? [])]
    .map((r) => ({ propertyId: Number(r.property_id), linkedAt: r.created_at ?? null }))
    .filter((r) => Number.isSafeInteger(r.propertyId))
    .sort((a, b) => String(b.linkedAt ?? "").localeCompare(String(a.linkedAt ?? "")));
  for (const b of buyers) {
    if (ownerSet.has(b.propertyId) || seen.has(b.propertyId)) continue; // never listed twice
    seen.add(b.propertyId);
    out.push({ propertyId: b.propertyId, role: "buyer", linkedAt: b.linkedAt });
  }
  for (const id of owners.sort((a, b) => b - a)) {
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ propertyId: id, role: "owner", linkedAt: null });
  }
  return out;
}

export const countByRole = (links: LinkedListing[]) => ({
  total: links.length,
  buyer: links.filter((l) => l.role === "buyer").length,
  owner: links.filter((l) => l.role === "owner").length,
});

/* ------------------------------------------------------ for the dropdown */

export type ListingOption = {
  id: number;
  title: string;
  area: string;
  price: number | null;
  status: string;
  thumb: string | null;
  ownerId: number | null;
  ownerName: string | null;
};

type RawListing = {
  id: number | string;
  title?: string | null;
  area?: string | null;
  city?: string | null;
  price?: number | string | null;
  status?: string | null;
  category?: string | null;
  owner_id?: number | string | null;
  property_photos?: { photo_type?: string | null; image_url?: string | null }[] | null;
};

const COVER: Record<string, string> = { Residential: "Front House", Commercial: "Shop Front", Industrial: "Factory Front", Land: "Front View" };

/** Cover photo address (the small copy when there is one), else any photo, else nothing. */
export function coverOf(l: Pick<RawListing, "category" | "property_photos">, smallCopy: (url: string) => string | null): string | null {
  const photos = (l.property_photos ?? []).filter((p): p is { photo_type?: string | null; image_url: string } => Boolean(p.image_url));
  const pick = photos.find((p) => p.photo_type === (COVER[l.category ?? ""] ?? "Front House")) ?? photos[0];
  return pick ? smallCopy(pick.image_url) ?? pick.image_url : null;
}

export function toOption(l: RawListing, ownerNames: Map<number, string>, smallCopy: (url: string) => string | null): ListingOption {
  const id = Number(l.id);
  const ownerId = l.owner_id === null || l.owner_id === undefined ? null : Number(l.owner_id);
  const place = [l.area, l.city].filter((x) => x && String(x).trim()).join(", ");
  const price = l.price === null || l.price === undefined || l.price === "" ? null : Number(l.price);
  return {
    id,
    title: (l.title && l.title.trim()) || place || `Listing #${id}`,
    area: place,
    price: price !== null && Number.isFinite(price) ? price : null,
    status: l.status || "",
    thumb: coverOf(l, smallCopy),
    ownerId,
    ownerName: ownerId !== null ? ownerNames.get(ownerId) ?? null : null,
  };
}

/** Search the dropdown by title or area (words in any order). */
export function filterOptions(options: ListingOption[], query: string): ListingOption[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return options;
  return options.filter((o) => {
    const hay = `${o.title} ${o.area} ${o.status} #${o.id}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
