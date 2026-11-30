/*
|--------------------------------------------------------------------------
| PHOTO SLOTS (pure, unit-tested)
|--------------------------------------------------------------------------
|
| The Media Manager has fixed photo slots for each kind of property. A photo in a slot is stored as
| <listing>/<Slot_Name>.jpg, with a mid-size copy in medium/ and a small copy in thumb/.
|
*/

import { BUCKET, jpgName } from "./photoSize";

export const MAX_SLOTS = 20;

export const PHOTO_SLOTS: Record<string, string[]> = {
  Residential: [
    "Front House", "Living Room", "Kitchen", "Master Bedroom", "Bedroom 2", "Bedroom 3", "Bathroom", "Car Porch", "Backyard",
    "Dining Area", "Bedroom 4", "Bathroom 2", "Bathroom 3", "Family Hall", "Study Room", "Balcony", "Staircase", "Garden", "Roof Top", "Street View",
  ],
  Commercial: [
    "Shop Front", "Interior", "Office Area", "Toilet", "Parking", "Road Frontage",
    "Ground Floor", "First Floor", "Second Floor", "Third Floor", "Mezzanine", "Pantry", "Storage", "Staircase", "Lift", "Rear Access", "Signage", "Surrounding Area",
    "Meeting Room", "Reception",
  ],
  Industrial: [
    "Factory Front", "Main Gate", "Office", "Warehouse", "Production Area", "Loading Bay", "Electrical Room", "Compound", "Road Access",
    "Office 2", "Warehouse 2", "Production Area 2", "Mezzanine", "Loading Bay 2", "Toilet", "Pantry", "Parking Area", "Boundary Wall", "Surrounding Area", "Signboard",
  ],
  Land: [
    "Front View", "Road Frontage", "Left Boundary", "Right Boundary", "Surrounding Area", "Drone View",
    "Entrance", "Access Road", "Front Boundary", "Rear Boundary", "Terrain", "Drainage", "Utilities", "Neighbouring Land", "Drone View 2", "Road Sign", "Surrounding Area 2", "Land Corner", "Land Centre", "Nearby Landmark",
  ],
};

export const slotsFor = (category: string | null | undefined): string[] => PHOTO_SLOTS[category ?? ""] ?? [];

/** The three storage paths of a slot's photo. */
export function slotPaths(propertyId: number | string, slot: string) {
  const file = jpgName(slot);
  return { file, main: `${propertyId}/${file}`, medium: `${propertyId}/medium/${file}`, thumb: `${propertyId}/thumb/${file}` };
}

/**
 * Moving an imported photo into a slot: which files to copy from and to. Returns null when the slot is not one
 * of the listing's slots or the photo address is not one of ours.
 */
export function movePlan(args: { propertyId: number | string; slot: string; slots: string[]; from: { bucket: string; paths: string[] } | null }) {
  const { propertyId, slot, slots, from } = args;
  if (!slots.includes(slot) || !from || from.bucket !== BUCKET || from.paths.length === 0) return null;
  const to = slotPaths(propertyId, slot);
  // from.paths is [main, medium, thumb] in that order (see filesFor)
  return { copies: from.paths.map((src, i) => ({ from: src, to: [to.main, to.medium, to.thumb][i] })).filter((c) => c.to), file: to.file, mainPath: to.main };
}

/** Checks a set of chosen moves before anything is copied: every slot must be one of the listing's, and no slot twice. */
export function checkMoves(entries: { id: number; slot: string }[], slots: string[]): { ok: true } | { ok: false; error: string } {
  if (entries.length === 0) return { ok: false, error: "Choose a photo slot first." };
  const seen = new Set<string>();
  for (const e of entries) {
    if (!slots.includes(e.slot)) return { ok: false, error: `"${e.slot}" is not a photo slot of this listing.` };
    if (seen.has(e.slot)) return { ok: false, error: `Two photos are set to ${e.slot}. Each slot takes one photo.` };
    seen.add(e.slot);
  }
  return { ok: true };
}

/** The event the photo slots listen for, to show a changed photo without reloading the page. */
export const PHOTOS_CHANGED_EVENT = "mib-photos-changed";
