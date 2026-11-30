import { ImageResponse } from "next/og";
import sharp from "sharp";
import { FONT_JAKARTA600, FONT_JAKARTA800, FONT_PLAYFAIR700, LOGO_PNG } from "./quickVideo/assets.generated";
import { BRAND } from "../site/brand";
import { placeOf, priceText, typeLabel, type ShareListing } from "./shareKit";
import { factItems, headlineFor, type Design } from "./posterDesign";

/*
| Draws the poster: the REAL photos (cropped, never repainted), the exact facts, and the brand footer,
| in the website's own fonts. The AI's only say is the palette, the layout, the headline and which photos.
*/

export const POSTER_W = 1080;
export const POSTER_H = 1350;

const toBuffer = (b64: string) => {
  const buf = Buffer.from(b64, "base64");
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
};
const FONTS = () => [
  { name: "PF", data: toBuffer(FONT_PLAYFAIR700), weight: 700 as const, style: "normal" as const },
  { name: "PJ", data: toBuffer(FONT_JAKARTA600), weight: 600 as const, style: "normal" as const },
  { name: "PJ", data: toBuffer(FONT_JAKARTA800), weight: 800 as const, style: "normal" as const },
];

/** A photo cropped to exactly w x h and returned as a small picture the renderer can embed. */
async function crop(photo: Buffer, w: number, h: number): Promise<string> {
  const out = await sharp(photo, { failOn: "none" }).rotate().resize({ width: w * 2 > 1600 ? 1600 : w * 2, height: h * 2 > 1600 ? 1600 : h * 2, fit: "cover", position: "attention" }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  return `data:image/jpeg;base64,${out.toString("base64")}`;
}

type Box = { w: number; h: number };
const BOXES = {
  hero: { hero: { w: 1080, h: 560 }, support: [{ w: 350, h: 180 }, { w: 350, h: 180 }, { w: 350, h: 180 }] },
  mosaic: { hero: { w: 690, h: 560 }, support: [{ w: 380, h: 275 }, { w: 380, h: 275 }, { w: 535, h: 170 }, { w: 535, h: 170 }] },
} as const satisfies Record<string, { hero: Box; support: Box[] }>;

export type PosterInput = { listing: ShareListing & { furnishing?: string | null }; design: Design; photos: Buffer[] };

export async function renderPoster({ listing, design, photos }: PosterInput): Promise<Buffer> {
  const p = design.palette;
  const layout = BOXES[design.layout];
  const heroSrc = await crop(photos[design.hero], layout.hero.w, layout.hero.h);
  const supportSrc = await Promise.all(design.support.slice(0, layout.support.length).map((i, k) => crop(photos[i], layout.support[k].w, layout.support[k].h)));

  const rent = listing.purpose === "For Rent";
  const tag = rent ? "FOR RENT" : "FOR SALE";
  const price = priceText(listing, "en");
  const place = placeOf(listing);
  const headline = headlineFor(design, listing);
  const kind = typeLabel(listing, "en");
  const facts = factItems(listing);
  const titleSize = Array.from(headline).length > 36 ? 46 : 56;

  const photo = (src: string, b: Box, key: string, extra: Record<string, string | number> = {}) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img key={key} src={src} width={b.w} height={b.h} alt="" style={{ width: b.w, height: b.h, objectFit: "cover", ...extra }} />
  );

  const top =
    design.layout === "hero" ? (
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", position: "relative", width: 1080, height: 560 }}>{photo(heroSrc, layout.hero, "hero")}</div>
        <div style={{ display: "flex", flexDirection: "row", justifyContent: "space-between", paddingLeft: 15, paddingRight: 15, marginTop: 10 }}>
          {supportSrc.map((s, k) => photo(s, layout.support[k], `s${k}`, { borderRadius: 10 }))}
        </div>
      </div>
    ) : (
      <div style={{ display: "flex", flexDirection: "column", paddingLeft: 15, paddingRight: 15, paddingTop: 15 }}>
        <div style={{ display: "flex", flexDirection: "row", justifyContent: "space-between" }}>
          {photo(heroSrc, layout.hero, "hero", { borderRadius: 12 })}
          <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
            {supportSrc.slice(0, 2).map((s, k) => photo(s, layout.support[k], `s${k}`, { borderRadius: 12 }))}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "row", justifyContent: "space-between", marginTop: 10 }}>
          {supportSrc.slice(2, 4).map((s, k) => photo(s, layout.support[k + 2], `s${k + 2}`, { borderRadius: 12 }))}
        </div>
      </div>
    );

  const element = (
    <div style={{ width: POSTER_W, height: POSTER_H, display: "flex", flexDirection: "column", background: p.bg, color: p.text, fontFamily: "PJ" }}>
      {top}

      {/* words */}
      <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, paddingLeft: 48, paddingRight: 48, paddingTop: 26 }}>
        <div style={{ display: "flex", flexDirection: "row", alignItems: "center" }}>
          <div style={{ display: "flex", background: p.accent, color: p.onAccent, fontWeight: 800, fontSize: 24, letterSpacing: 2, paddingLeft: 18, paddingRight: 18, paddingTop: 6, paddingBottom: 6, borderRadius: 6 }}>{tag}</div>
          {kind && kind !== "Property" ? <div style={{ display: "flex", marginLeft: 16, color: p.muted, fontWeight: 600, fontSize: 24 }}>{kind}</div> : null}
        </div>
        <div style={{ display: "flex", marginTop: 14, fontFamily: "PF", fontWeight: 700, fontSize: titleSize, lineHeight: 1.1 }}>{headline}</div>
        {place ? <div style={{ display: "flex", marginTop: 8, color: p.muted, fontWeight: 600, fontSize: 28 }}>{place}</div> : null}
        <div style={{ display: "flex", flexDirection: "row", alignItems: "center", marginTop: 18 }}>
          {price ? <div style={{ display: "flex", fontFamily: "PF", fontWeight: 700, fontSize: 70, color: p.accent }}>{price}</div> : null}
        </div>
        <div style={{ display: "flex", flexDirection: "row", flexWrap: "wrap", marginTop: 14 }}>
          {facts.map((f) => (
            <div key={f.label} style={{ display: "flex", flexDirection: "column", background: p.panel, borderRadius: 10, paddingLeft: 16, paddingRight: 16, paddingTop: 8, paddingBottom: 8, marginRight: 12, marginBottom: 10 }}>
              <div style={{ display: "flex", color: p.muted, fontSize: 18, fontWeight: 600 }}>{f.label}</div>
              <div style={{ display: "flex", fontSize: 28, fontWeight: 800 }}>{f.value}</div>
            </div>
          ))}
        </div>
      </div>

      {/* footer */}
      <div style={{ display: "flex", flexDirection: "row", alignItems: "center", justifyContent: "space-between", background: p.panel, height: 110, paddingLeft: 48, paddingRight: 48 }}>
        <div style={{ display: "flex", flexDirection: "row", alignItems: "center" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={LOGO_PNG} width={84} height={58} alt="" />
          <div style={{ display: "flex", flexDirection: "column", marginLeft: 16 }}>
            <div style={{ display: "flex", fontFamily: "PF", fontWeight: 700, fontSize: 32 }}>{BRAND.name}</div>
            <div style={{ display: "flex", color: p.muted, fontSize: 19, fontWeight: 600 }}>{BRAND.renNumber ? `REN ${BRAND.renNumber}` : "Your Property, Our Priority"}</div>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
          <div style={{ display: "flex", fontWeight: 800, fontSize: 32, color: p.accent }}>{`WhatsApp ${BRAND.whatsappDisplay}`}</div>
          <div style={{ display: "flex", color: p.muted, fontSize: 20, fontWeight: 600 }}>{BRAND.siteUrl.replace(/^https?:\/\//, "")}</div>
        </div>
      </div>
    </div>
  );

  const png = Buffer.from(await new ImageResponse(element, { width: POSTER_W, height: POSTER_H, fonts: FONTS() }).arrayBuffer());
  return sharp(png).jpeg({ quality: 90, mozjpeg: true }).toBuffer();
}
