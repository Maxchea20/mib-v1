/*
|--------------------------------------------------------------------------
| HOOK POSTER (pure: the brief for the image model, and the checks)
|--------------------------------------------------------------------------
|
| A hook poster is the first 2 seconds of a TikTok / Reel: one big idea, the presenter pointing at it,
| one action line. The design is NOT a fixed template: the image model designs each one, so the look
| changes every time. The words are given exactly and checked afterwards.
|
*/

export const POSTER_SIZE = "1152x2048"; // 9:16

export const CONTACT = {
  action: "ASK MAX",
  phone: "016-5210993",
  name: "Max Chea",
};

export type HookStyle = "price" | "question" | "feature" | "versus" | "explainer";

export const HOOK_STYLES: { id: HookStyle; label: string; hint: string }[] = [
  { id: "price", label: "Price", hint: "Opens with the price number, very large" },
  { id: "question", label: "Question", hint: "Opens with a question that makes people stop" },
  { id: "feature", label: "Feature", hint: "Opens with the one thing that makes it special" },
  { id: "versus", label: "A vs B", hint: "Two things compared, like Freehold vs Leasehold" },
  { id: "explainer", label: "Explainer", hint: "A topic with 3 short cards, like Zoning 101" },
];

export type HookInput = {
  style: HookStyle;
  headline: string;
  points: string[]; // 0-3 short lines, shown as cards or badges
  /** Optional extra line (for example the area). */
  kicker?: string;
  /** Facts about a real listing the poster may use. Empty for a topic poster. */
  listingFacts?: string[];
  hasPhoto: boolean;
};

const clean = (s: unknown, max: number) =>
  String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** The words that must appear on the poster, exactly as typed. */
export function expectedTexts(input: HookInput): string[] {
  const out = [clean(input.headline, 60)];
  if (input.kicker) out.push(clean(input.kicker, 40));
  for (const p of input.points.slice(0, 3)) out.push(clean(p, 40));
  out.push(CONTACT.action, CONTACT.phone);
  return out.filter(Boolean);
}

export function normalizeInput(input: unknown): HookInput {
  const raw = (input ?? {}) as Record<string, unknown>;
  const style = HOOK_STYLES.some((s) => s.id === raw.style) ? (raw.style as HookStyle) : "question";
  const points = (Array.isArray(raw?.points) ? raw.points : []).map((p: unknown) => clean(p, 40)).filter(Boolean).slice(0, 3);
  const facts = (Array.isArray(raw?.listingFacts) ? raw.listingFacts : []).map((p: unknown) => clean(p, 120)).filter(Boolean).slice(0, 20);
  return {
    style,
    headline: clean(raw?.headline, 60),
    points,
    kicker: clean(raw?.kicker, 40) || undefined,
    listingFacts: facts,
    hasPhoto: !!raw?.hasPhoto,
  };
}

const STYLE_BRIEF: Record<HookStyle, string> = {
  price: "The price is the hero: set it enormous in a bold outlined colour. Everything else supports it.",
  question: "The headline is a question that makes a viewer stop scrolling. Make it huge and punchy.",
  feature: "Lead with the single feature that makes this special; the headline is that feature.",
  versus: "Show two things side by side with a large 'VS.' between them, each with a small icon.",
  explainer: "A topic poster: a big title, then one card per point (icon plus 2-4 words), clearly separated.",
};

export function buildPrompt(input: HookInput): string {
  const lines: string[] = [];
  lines.push(`CREATE ONE VERTICAL 9:16 SOCIAL VIDEO HOOK POSTER (TikTok / Instagram Reels / Facebook Reels).`);
  lines.push(`It is shown for the first 2 seconds of a short video, so a viewer must understand it in one glance.`);
  lines.push("");
  lines.push(`PEOPLE:`);
  lines.push(`- The FIRST supplied image is the presenter (the business owner) standing in front of a green screen.`);
  lines.push(`- Cut him out cleanly (remove all the green) and place him on the poster, large, in the lower half, pointing toward the content.`);
  lines.push(`- Keep his face, hair, glasses, build, clothes and hand gesture EXACTLY as in the photo. Do not slim, age, smooth or alter him. Give him a thin bright outline glow so he pops from the background.`);
  lines.push(`- Never draw any other person.`);
  lines.push("");
  lines.push(`BACKGROUND:`);
  if (input.hasPhoto) {
    lines.push(`- The other supplied photo(s) are the REAL property. Use the best one as the background or hero image behind the text. Keep the property truthful and recognisable: do not invent rooms, windows, features or surroundings.`);
  } else {
    lines.push(`- No property photo is supplied. Design a fitting background scene for the topic (for example a generic Malaysian industrial estate, street or neighbourhood). It must be clearly generic and must not look like a specific named property.`);
  }
  lines.push("");
  lines.push(`WORDS (these are the ONLY words on the poster, spelled EXACTLY as written, nothing else):`);
  lines.push(`- Main headline: "${clean(input.headline, 60)}"`);
  if (input.kicker) lines.push(`- Small line above the headline: "${clean(input.kicker, 40)}"`);
  input.points.forEach((p, i) => lines.push(`- Point ${i + 1} (a card or badge with a simple icon): "${p}"`));
  lines.push(`- Action line at the bottom, in a rounded pill with a WhatsApp icon: "${CONTACT.action}"  and the number "${CONTACT.phone}"`);
  lines.push(`Do not add any other text, prices, numbers, URLs, QR codes, logos or brand names. Do not change digits or spellings.`);
  lines.push("");
  if (input.listingFacts && input.listingFacts.length > 0) {
    lines.push(`The only listing facts you may rely on (do not show them unless listed in WORDS above):`);
    input.listingFacts.forEach((f) => lines.push(`- ${f}`));
    lines.push("");
  }
  lines.push(`HOOK STYLE: ${STYLE_BRIEF[input.style]}`);
  lines.push("");
  lines.push(`DESIGN:`);
  lines.push(`- Make a fresh, bold design every time. Do not use a fixed template. You choose colours, type, layout and graphic elements to suit this topic.`);
  lines.push(`- Style: high-energy social video thumbnail. Huge heavy headline with a thick contrasting outline and shadow, bright accent colours, clear icons, strong contrast. Professional, not cluttered.`);
  lines.push(`- Maximum 3 pieces of supporting information. Large text only: it must be readable on a phone at thumbnail size.`);
  lines.push("");
  lines.push(`SAFE AREAS (the apps cover these with their own buttons and captions):`);
  lines.push(`- Keep all important text inside the area from 8% to 72% of the height, and at least 8% from the left edge and 14% from the right edge.`);
  lines.push(`- The bottom 22% may show the presenter's body and background only. The action pill sits just above that area, at about 70-76% of the height.`);
  lines.push("");
  lines.push(`Return ONE finished poster image only.`);
  return lines.join("\n");
}

/** Which of the expected texts a reading of the poster did not contain (case and spacing ignored). */
export function missingTexts(expected: string[], read: string): string[] {
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const hay = norm(read);
  return expected.filter((t) => !hay.includes(norm(t)));
}

/** "RM1.8M", "RM450K": the price as a poster headline, or "" when there is none. */
export function priceHeadline(price: unknown): string {
  const n = Number(String(price ?? "").replace(/[^\d.]/g, ""));
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n >= 1_000_000) return `RM${String(Math.round(n / 100_000) / 10).replace(/\.0$/, "")}M`;
  if (n >= 1000) return `RM${Math.round(n / 1000)}K`;
  return `RM${Math.round(n)}`;
}

const num = (v: unknown) => {
  const n = Number(String(v ?? "").replace(/[^\d.]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** First guess for the headline, kicker and points, from the listing's own fields. Editable by the user. */
export function suggestFromListing(input: unknown, style: HookStyle): { headline: string; kicker: string; points: string[] } {
  const listing = (input ?? {}) as Record<string, unknown>;
  const where = clean(listing?.area || listing?.city, 40).toUpperCase();
  const kind = clean(listing?.property_sub_type || listing?.property_type, 40).toUpperCase();
  const points: string[] = [];
  const beds = num(listing?.bedrooms);
  const baths = num(listing?.bathrooms);
  if (beds) points.push(`${beds} BEDS${baths ? ` | ${baths} BATHS` : ""}`);
  const built = num(listing?.built_up);
  if (built) points.push(`${Math.round(built).toLocaleString("en-MY")} SQFT`);
  const tenure = clean(listing?.tenure, 20).toUpperCase();
  if (tenure) points.push(tenure);
  const price = priceHeadline(listing?.price);
  const headline =
    style === "price" && price
      ? price
      : style === "question"
        ? `${kind || "NEW LISTING"} IN ${where || "IPOH"}?`
        : style === "feature"
          ? clean(listing?.headline || listing?.title, 60).toUpperCase()
          : price || kind;
  return { headline: clean(headline, 60), kicker: where, points: points.slice(0, 3) };
}
