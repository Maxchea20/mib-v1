import { ImageResponse } from "next/og";
import sharp from "sharp";
import { FONT_JAKARTA600, FONT_JAKARTA800, FONT_PLAYFAIR700, LOGO_PNG } from "./quickVideo/assets.generated";

/*
| The poster footer is drawn HERE, not by the AI: the agent's real profile photo (never redrawn), the real logo
| and the exact contact details. The AI only designs the part above it.
*/

export const FOOTER_W = 1280;
export const FOOTER_H = 210;

const NAVY = "#0B1220";
const GOLD = "#D4AF37";
const CREAM = "#F4EFE4";

const toBuffer = (b64: string) => {
  const buf = Buffer.from(b64, "base64");
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
};

export const CONTACT = { name: "MAX CHEA", phone: "016-5210993", site: "maxproperty.my", facebook: "Facebook.com/maxzchea", tagline: "Your Property, Our Priority." };

export async function renderFooter(photo: Buffer | null): Promise<Buffer> {
  const face = photo
    ? `data:image/jpeg;base64,${(await sharp(photo, { failOn: "none" }).rotate().resize({ width: 480, height: 420, fit: "cover", position: "top" }).jpeg({ quality: 90 }).toBuffer()).toString("base64")}`
    : null;

  const el = (
    <div style={{ width: FOOTER_W, height: FOOTER_H, display: "flex", flexDirection: "row", alignItems: "center", background: NAVY, borderTop: `4px solid ${GOLD}`, color: CREAM, fontFamily: "PJ" }}>
      {face ? (
        <div style={{ display: "flex", position: "relative", width: 240, height: FOOTER_H - 4 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={face} width={240} height={FOOTER_H - 4} alt="" style={{ width: 240, height: FOOTER_H - 4, objectFit: "cover" }} />
          <div style={{ display: "flex", position: "absolute", top: 0, right: 0, width: 80, height: FOOTER_H - 4, background: `linear-gradient(to right, rgba(11,18,32,0), ${NAVY})` }} />
        </div>
      ) : (
        <div style={{ display: "flex", width: 40 }} />
      )}
      <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, paddingLeft: 12 }}>
        <div style={{ display: "flex", fontFamily: "PF", fontWeight: 700, fontSize: 58, color: GOLD, letterSpacing: 2 }}>{CONTACT.name}</div>
        <div style={{ display: "flex", fontWeight: 600, fontSize: 24, letterSpacing: 10, color: CREAM }}>PROPERTY</div>
        <div style={{ display: "flex", fontFamily: "PF", fontSize: 28, marginTop: 10, color: CREAM }}>{CONTACT.tagline}</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", paddingRight: 24, marginRight: 28, borderRight: `2px solid ${GOLD}`, paddingLeft: 28, borderLeft: `2px solid ${GOLD}` }}>
        <div style={{ display: "flex", fontWeight: 800, fontSize: 36, color: GOLD }}>{CONTACT.phone}</div>
        <div style={{ display: "flex", fontWeight: 800, fontSize: 32, marginTop: 6 }}>{CONTACT.site}</div>
        <div style={{ display: "flex", fontWeight: 600, fontSize: 26, marginTop: 6, color: CREAM }}>{CONTACT.facebook}</div>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={LOGO_PNG} width={176} height={121} alt="" style={{ marginRight: 28 }} />
    </div>
  );

  const png = Buffer.from(
    await new ImageResponse(el, {
      width: FOOTER_W,
      height: FOOTER_H,
      fonts: [
        { name: "PF", data: toBuffer(FONT_PLAYFAIR700), weight: 700, style: "normal" },
        { name: "PJ", data: toBuffer(FONT_JAKARTA600), weight: 600, style: "normal" },
        { name: "PJ", data: toBuffer(FONT_JAKARTA800), weight: 800, style: "normal" },
      ],
    }).arrayBuffer()
  );
  return png;
}

/** The AI poster with the real footer added underneath. */
export async function withFooter(poster: Buffer, photo: Buffer | null): Promise<Buffer> {
  const base = await sharp(poster, { failOn: "none" }).resize({ width: FOOTER_W }).png().toBuffer();
  const meta = await sharp(base).metadata();
  const h = meta.height ?? 960;
  const footer = await renderFooter(photo);
  return sharp({ create: { width: FOOTER_W, height: h + FOOTER_H, channels: 3, background: NAVY } })
    .composite([{ input: base, top: 0, left: 0 }, { input: footer, top: h, left: 0 }])
    .png()
    .toBuffer();
}
