/*
|--------------------------------------------------------------------------
| AI POSTER: THE DESIGN CHOICES (pure, unit-tested)
|--------------------------------------------------------------------------
|
| The AI only CHOOSES: a colour palette, a layout, a short headline and which of the listing's own photos
| to show. It never draws the photos or the words. Everything it says is checked here and replaced by a safe
| default when it is not one of the allowed choices. The real photos and the exact facts are put in by the
| server (see posterRender.tsx).
|
*/

import { placeOf, sizeWithUnit, type ShareListing } from "./shareKit";

export type Palette = { name: string; bg: string; panel: string; text: string; muted: string; accent: string; onAccent: string };

export const PALETTES: Palette[] = [
  { name: "midnight", bg: "#0B1220", panel: "#111B2E", text: "#F4EFE4", muted: "#A9B2C3", accent: "#D4AF37", onAccent: "#0B1220" },
  { name: "ivory", bg: "#F6F1E7", panel: "#FFFFFF", text: "#14213D", muted: "#5B6475", accent: "#1F6B4A", onAccent: "#FFFFFF" },
  { name: "charcoal", bg: "#161616", panel: "#222222", text: "#F2EDE6", muted: "#B3ABA0", accent: "#C8794A", onAccent: "#161616" },
  { name: "forest", bg: "#0F2A22", panel: "#16382D", text: "#F3EEDD", muted: "#A8BDB2", accent: "#E3C16F", onAccent: "#0F2A22" },
];

export const LAYOUTS = ["hero", "mosaic"] as const;
export type Layout = (typeof LAYOUTS)[number];

/** How many supporting photos each layout has room for. */
export const SUPPORT_SLOTS: Record<Layout, number> = { hero: 3, mosaic: 4 };

export const MAX_POSTER_PHOTOS = 20;

export type Design = { palette: Palette; layout: Layout; headline: string | null; hero: number; support: number[] };

const isIndex = (v: unknown, count: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v < count;

/** One short line of plain words: no control characters, no prices, no more than `max` characters. */
export function cleanLine(v: unknown, max = 48): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/[\u0000-\u001f\u007f<>{}]/g, " ").replace(/\s+/g, " ").trim();
  if (!t || /\b(rm|myr)\s*[\d,.]+|\d{4,}|https?:|www\./i.test(t)) return null;
  const chars = Array.from(t);
  return chars.length > max ? null : t;
}

/**
 * Turns the AI's answer into a safe design. `coverIndex` is the cover photo (used when the AI's hero is not a valid photo).
 * Support photos are unique, never the hero, and capped by the layout.
 */
export function chooseDesign(raw: unknown, photoCount: number, coverIndex = 0): Design {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const palette = PALETTES.find((p) => p.name === r.palette) ?? PALETTES[0];
  const layout = (LAYOUTS as readonly string[]).includes(r.layout as string) ? (r.layout as Layout) : "hero";
  const cover = isIndex(coverIndex, photoCount) ? coverIndex : 0;
  const hero = isIndex(r.hero, photoCount) ? r.hero : cover;

  const wanted = Array.isArray(r.support) ? r.support.filter((i): i is number => isIndex(i, photoCount)) : [];
  const support: number[] = [];
  for (const i of [...wanted, ...Array.from({ length: photoCount }, (_, k) => k)]) {
    if (i !== hero && !support.includes(i)) support.push(i);
    if (support.length >= SUPPORT_SLOTS[layout]) break;
  }
  return { palette, layout, headline: cleanLine(r.headline), hero, support };
}

export type FactItem = { label: string; value: string };

/** The facts shown on the poster, straight from the listing. Only what exists; nothing is made up. */
export function factItems(l: ShareListing & { furnishing?: string | null }): FactItem[] {
  const out: FactItem[] = [];
  const add = (label: string, value: string | number | null | undefined) => {
    const v = typeof value === "number" ? String(value) : (value ?? "").trim();
    if (v) out.push({ label, value: v });
  };
  if (Number(l.bedrooms) > 0) add("Bedrooms", Number(l.bedrooms));
  if (Number(l.bathrooms) > 0) add("Bathrooms", Number(l.bathrooms));
  add("Built-up", sizeWithUnit(l.built_up));
  add("Land", sizeWithUnit(l.land_size));
  add("Tenure", l.tenure);
  add("Furnishing", l.furnishing);
  return out.slice(0, 6);
}

/** The headline: the AI's if it is clean, otherwise the listing's own title. */
export function headlineFor(design: Pick<Design, "headline">, l: Pick<ShareListing, "title" | "area" | "city" | "state">): string {
  const own = design.headline ?? cleanLine(l.title, 70) ?? placeOf(l);
  return Array.from(own || "Property for sale").slice(0, 70).join("");
}
