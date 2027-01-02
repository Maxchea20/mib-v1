import { ImageResponse } from "next/og";
import { FONT_JAKARTA600, FONT_JAKARTA800, FONT_PLAYFAIR700, LOGO_PNG } from "./assets.generated";
import type { LoanCopy } from "../../site/loanEstimate";
import { fitHook, styleOf, type TextStyle, type TextStyleId } from "./textStyles";
import { WIDTH, type EndCopy, type PhotoInfo, type FactsCopy, type OpeningCopy, type VideoLang } from "./plan";

/*
| The words drawn on the video, as transparent pictures, in the same fonts and colours as the
| website. EVERYTHING is drawn in ONE pass onto a tall sheet and then cut into slices: loading
| the fonts (the Chinese one is large) is the slow part, so it must happen only once per video.
|
|   header   brand at the top of every photo scene
|   opening  FOR SALE tag, title, price and place
|   label    one small band per room label
|   facts    the "at a glance" card
|   end      closing card: WhatsApp, REN, website
*/

const GOLD = "#D4AF37";
const CREAM = "#F4EFE4";
const SOFT = "#E9D9A6";
const MUTED = "#A7A092";

export const HEADER_H = 100;
export const OPENING_H = 330;
export const HOOK_H = 420;
/** A styled hook needs room around the letters for its edge and glow. */
export const STYLED_HOOK_H = 480;
export const LABEL_H = 260;
export const FACTS_H = 1200;
export const LOAN_H = 1200;
export const END_H = 1200;

export type Slice = { top: number; height: number };
export type SheetSpec = {
  lang: VideoLang;
  opening: OpeningCopy;
  /** The big stop-the-scroll line, or null for the normal title card. */
  hook: string | null;
  /** The look of the hook and of the price on the facts card. */
  textStyle?: TextStyleId;
  /** Also draw the hook's words alone, without their box (for the typewriter). */
  hookWords?: boolean;
  /** One entry per label band: the room name (may be empty) and one real fact about the property (may be null). */
  labels: { text: string; info: PhotoInfo | null }[];
  facts: FactsCopy | null;
  /** The financing card: words plus the three amounts, already formatted. */
  loan: { copy: LoanCopy; down: string; amount: string; monthly: string } | null;
  end: EndCopy;
};
export type SheetLayout = { header: Slice; opening: Slice; hook: Slice | null; hookBox: Slice | null; hookWords: Slice | null; labels: Slice[]; facts: Slice | null; loan: Slice | null; end: Slice };

type Font = { name: string; data: ArrayBuffer; weight: 400 | 600 | 700 | 800; style: "normal" };

const toBuffer = (b64: string) => {
  const buf = Buffer.from(b64, "base64");
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
};

let baseFonts: Font[] | null = null;
let zhFonts: Font[] | null = null;

async function fontsFor(lang: VideoLang): Promise<Font[]> {
  baseFonts ??= [
    { name: "PF", data: toBuffer(FONT_PLAYFAIR700), weight: 700, style: "normal" },
    { name: "PJ", data: toBuffer(FONT_JAKARTA600), weight: 600, style: "normal" },
    { name: "PJ", data: toBuffer(FONT_JAKARTA800), weight: 800, style: "normal" },
  ];
  if (lang !== "zh") return baseFonts;
  if (!zhFonts) {
    // Only loaded when a video is made in Chinese.
    const { FONT_ZH, FONT_ZH_LATIN } = await import("./assets.zh.generated");
    zhFonts = [
      { name: "ZH", data: toBuffer(FONT_ZH), weight: 700, style: "normal" },
      { name: "ZH", data: toBuffer(FONT_ZH_LATIN), weight: 700, style: "normal" },
    ];
  }
  return [...baseFonts, ...zhFonts];
}

/**
 * Words in one of the styles. The edge is a second copy of the words behind the first, so it never
 * eats into the letters. "box" draws only the box and "words" only the letters, in the same place.
 * Glows and shadows are added afterwards (textFrames.ts): drawing them here is far slower.
 */
function StyledWords({ lines, style, size, font, weight, part }: { lines: string[]; style: TextStyle; size: number; font: string; weight: 700 | 800; part: "all" | "box" | "words" }) {
  const base = { display: "flex", whiteSpace: "nowrap", fontFamily: font, fontWeight: weight, fontSize: size, lineHeight: 1.2 } as const;
  const edgeW = style.edge ? Math.round(style.edge.em * size * 2) : 0;
  const pad = style.box ? `${Math.round(size * 0.16)}px ${Math.round(size * 0.34)}px` : "0px";
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", position: "relative", padding: pad, borderRadius: Math.round(size * 0.22), backgroundColor: style.box && part !== "words" ? style.box : "transparent" }}>
      {style.edge && part !== "box" ? (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", position: "absolute", top: 0, left: 0, right: 0 }}>
          {lines.map((line, i) => <div key={i} style={{ ...base, color: style.edge!.color, WebkitTextStroke: `${edgeW}px ${style.edge!.color}` }}>{line}</div>)}
        </div>
      ) : null}
      {lines.map((line, i) => (
        <div key={i} style={{ ...base, color: part === "box" ? "transparent" : style.fill, ...(style.gradient && part !== "box" ? { backgroundImage: style.gradient, backgroundClip: "text", color: "transparent" } : {}) }}>{line}</div>
      ))}
    </div>
  );
}

export async function renderSheet(spec: SheetSpec): Promise<{ png: Buffer; layout: SheetLayout }> {
  const zh = spec.lang === "zh";
  // Heading and body fonts: Playfair + Jakarta for English / Malay, Noto Sans SC for Chinese.
  const head = zh ? "ZH" : "PF";
  const body = zh ? "ZH" : "PJ";
  const w700 = 700 as const;
  const w600 = zh ? 700 : (600 as const);
  const w800 = zh ? 700 : (800 as const);
  const caps = zh ? "none" : ("uppercase" as const);

  const layout: SheetLayout = { header: { top: 0, height: HEADER_H }, opening: { top: 0, height: OPENING_H }, hook: null, hookBox: null, hookWords: null, labels: [], facts: null, loan: null, end: { top: 0, height: END_H } };
  let y = 0;
  layout.header.top = y; y += HEADER_H;
  layout.opening.top = y; y += OPENING_H;
  const style = styleOf(spec.textStyle);
  const classic = style.id === "classic";
  const hookH = classic ? HOOK_H : STYLED_HOOK_H;
  if (spec.hook) { layout.hook = { top: y, height: hookH }; y += hookH; }
  if (spec.hook && spec.hookWords) {
    layout.hookBox = { top: y, height: hookH }; y += hookH;
    layout.hookWords = { top: y, height: hookH }; y += hookH;
  }
  spec.labels.forEach(() => { layout.labels.push({ top: y, height: LABEL_H }); y += LABEL_H; });
  if (spec.facts) { layout.facts = { top: y, height: FACTS_H }; y += FACTS_H; }
  if (spec.loan) { layout.loan = { top: y, height: LOAN_H }; y += LOAN_H; }
  layout.end.top = y; y += END_H;
  const total = y;

  const o = spec.opening;
  const hookLen = Array.from(spec.hook ?? "").length;
  const hookSize = zh ? (hookLen <= 10 ? 112 : hookLen <= 18 ? 92 : 78) : hookLen <= 22 ? 104 : hookLen <= 38 ? 90 : 78;
  const styledFont = zh ? "ZH" : "PJ";
  const fitted = fitHook(spec.hook ?? "");
  const titleSize = Array.from(o.title).length > 24 ? 60 : 72;

  const element = (
    <div style={{ width: WIDTH, height: total, display: "flex", flexDirection: "column" }}>
      {/* header */}
      <div style={{ width: WIDTH, height: HEADER_H, display: "flex", alignItems: "center", paddingLeft: 60 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={LOGO_PNG} width={96} height={66} alt="" />
        <div style={{ display: "flex", marginLeft: 18, fontFamily: "PF", fontWeight: 700, fontSize: 42, color: CREAM }}>Max Property</div>
      </div>

      {/* opening */}
      <div style={{ width: WIDTH, height: OPENING_H, display: "flex", flexDirection: "column", paddingLeft: 60, paddingRight: 60 }}>
        <div style={{ display: "flex" }}>
          <div style={{ display: "flex", border: `3px solid ${GOLD}`, color: GOLD, backgroundColor: "rgba(10,10,11,0.65)", fontFamily: body, fontWeight: w800, fontSize: 28, letterSpacing: zh ? 4 : 5, padding: "8px 26px", borderRadius: 99 }}>{o.tag}</div>
        </div>
        <div style={{ display: "flex", marginTop: 20, fontFamily: head, fontWeight: w700, fontSize: titleSize, lineHeight: 1.12, color: CREAM }}>{o.title}</div>
        {o.sub ? <div style={{ display: "flex", marginTop: 14, fontFamily: body, fontWeight: w600, fontSize: 34, color: SOFT }}>{o.sub}</div> : null}
      </div>

      {/* hook */}
      {spec.hook
        ? (spec.hookWords ? (["all", "box", "words"] as const) : (["all"] as const)).map((part) =>
            classic ? (
              <div key={part} style={{ width: WIDTH, height: hookH, display: "flex", flexDirection: "column", alignItems: "flex-start", paddingLeft: 60, paddingRight: 60 }}>
                <div style={{ display: "flex", flexDirection: "column", width: 960, padding: "34px 44px 38px", borderRadius: 32, ...(part === "words" ? { border: "2px solid transparent" } : { backgroundColor: "rgba(10,10,11,0.72)", border: "2px solid rgba(212,175,55,0.7)" }) }}>
                  <div style={{ display: "flex", width: 84, height: 6, backgroundColor: part === "words" ? "transparent" : GOLD, borderRadius: 3, marginBottom: 20 }} />
                  <div style={{ display: "flex", fontFamily: head, fontWeight: w700, fontSize: hookSize, lineHeight: 1.14, color: part === "box" ? "transparent" : CREAM }}>{spec.hook}</div>
                </div>
              </div>
            ) : (
              // kept clear of the app buttons on the right
              <div key={part} style={{ width: WIDTH, height: hookH, display: "flex", alignItems: "center", justifyContent: "center", paddingLeft: 40, paddingRight: 100 }}>
                <StyledWords lines={fitted.lines} style={style} size={fitted.size} font={styledFont} weight={w800} part={part} />
              </div>
            )
          )
        : null}

      {/* room labels: room name, then one real fact */}
      {spec.labels.map((label, i) => (
        <div key={i} style={{ width: WIDTH, height: LABEL_H, display: "flex", flexDirection: "column", paddingLeft: 60, paddingRight: 60 }}>
          <div style={{ display: "flex", width: 84, height: 6, backgroundColor: GOLD, borderRadius: 3, marginBottom: 16, marginTop: 20 }} />
          {label.text ? <div style={{ display: "flex", fontFamily: head, fontWeight: w700, fontSize: Array.from(label.text).length > 16 ? 50 : 64, lineHeight: 1.12, color: CREAM }}>{label.text}</div> : null}
          {label.info ? (
            <div style={{ display: "flex", alignItems: "center", marginTop: label.text ? 12 : 0, fontFamily: body, fontWeight: w600, fontSize: Array.from(label.info.value).length > 26 ? 34 : 42, color: SOFT }}>
              <div style={{ display: "flex", fontWeight: w800, fontSize: 26, letterSpacing: zh ? 3 : 4, textTransform: caps, color: GOLD, marginRight: 18 }}>{label.info.label}</div>
              <div style={{ display: "flex" }}>{label.info.value}</div>
            </div>
          ) : null}
        </div>
      ))}

      {/* facts card */}
      {spec.facts ? (
        <div style={{ width: WIDTH, height: FACTS_H, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ display: "flex", flexDirection: "column", width: 940, padding: 56, borderRadius: 36, backgroundColor: "rgba(10,10,11,0.74)", border: "2px solid rgba(212,175,55,0.55)" }}>
            <div style={{ display: "flex", width: 84, height: 6, backgroundColor: GOLD, borderRadius: 3, marginBottom: 22 }} />
            <div style={{ display: "flex", fontFamily: body, fontWeight: w800, fontSize: 34, letterSpacing: zh ? 6 : 7, textTransform: caps, color: GOLD, marginBottom: 12 }}>{spec.facts.heading}</div>
            {spec.facts.rows.map((r, i) => (
              <div key={i} style={{ display: "flex", flexDirection: "column", paddingTop: 24, paddingBottom: 22, borderTop: i === 0 ? "0px solid transparent" : "1px solid rgba(244,239,228,0.18)" }}>
                <div style={{ display: "flex", fontFamily: body, fontWeight: w600, fontSize: 28, letterSpacing: zh ? 3 : 4, textTransform: caps, color: MUTED }}>{r.label}</div>
                {r.big && !classic ? (
                  <div style={{ display: "flex", marginTop: 14, marginBottom: 6 }}>
                    <StyledWords lines={[r.value]} style={style} size={84} font={styledFont} weight={w800} part="all" />
                  </div>
                ) : (
                <div style={{ display: "flex", marginTop: 6, fontFamily: r.big ? head : body, fontWeight: r.big ? w700 : w600, fontSize: r.big ? 84 : Array.from(r.value).length > 22 ? 42 : 54, lineHeight: 1.12, color: r.big ? GOLD : CREAM }}>{r.value}</div>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* financing card */}
      {spec.loan ? (
        <div style={{ width: WIDTH, height: LOAN_H, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ display: "flex", flexDirection: "column", width: 940, padding: 56, borderRadius: 36, backgroundColor: "rgba(10,10,11,0.76)", border: "2px solid rgba(212,175,55,0.55)" }}>
            <div style={{ display: "flex", width: 84, height: 6, backgroundColor: GOLD, borderRadius: 3, marginBottom: 22 }} />
            <div style={{ display: "flex", fontFamily: body, fontWeight: w800, fontSize: 34, letterSpacing: zh ? 6 : 7, textTransform: caps, color: GOLD, marginBottom: 12 }}>{spec.loan.copy.heading}</div>
            <div style={{ display: "flex", flexDirection: "column", paddingTop: 22, paddingBottom: 20 }}>
              <div style={{ display: "flex", fontFamily: body, fontWeight: w600, fontSize: 28, letterSpacing: zh ? 3 : 4, textTransform: caps, color: MUTED }}>{spec.loan.copy.downPayment}</div>
              <div style={{ display: "flex", marginTop: 6, fontFamily: body, fontWeight: w600, fontSize: 58, color: CREAM }}>{spec.loan.down}</div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", paddingTop: 22, paddingBottom: 20, borderTop: "1px solid rgba(244,239,228,0.18)" }}>
              <div style={{ display: "flex", fontFamily: body, fontWeight: w600, fontSize: 28, letterSpacing: zh ? 3 : 4, textTransform: caps, color: MUTED }}>{spec.loan.copy.loanAmount}</div>
              <div style={{ display: "flex", marginTop: 6, fontFamily: body, fontWeight: w600, fontSize: 58, color: CREAM }}>{spec.loan.amount}</div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", paddingTop: 22, paddingBottom: 26, borderTop: "1px solid rgba(244,239,228,0.18)" }}>
              <div style={{ display: "flex", fontFamily: body, fontWeight: w600, fontSize: 28, letterSpacing: zh ? 3 : 4, textTransform: caps, color: MUTED }}>{spec.loan.copy.monthly}</div>
              <div style={{ display: "flex", alignItems: "flex-end", marginTop: 6 }}>
                <div style={{ display: "flex", fontFamily: head, fontWeight: w700, fontSize: 88, lineHeight: 1.1, color: GOLD }}>{spec.loan.monthly}</div>
                <div style={{ display: "flex", marginLeft: 14, marginBottom: 12, fontFamily: body, fontWeight: w600, fontSize: 34, color: SOFT }}>{spec.loan.copy.perMonth}</div>
              </div>
            </div>
            <div style={{ display: "flex", paddingTop: 22, borderTop: "1px solid rgba(244,239,228,0.18)", fontFamily: body, fontWeight: w600, fontSize: 28, lineHeight: 1.4, color: "#D8D2C4" }}>{spec.loan.copy.note}</div>
          </div>
        </div>
      ) : null}

      {/* end card */}
      <div style={{ width: WIDTH, height: END_H, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", paddingLeft: 60, paddingRight: 60 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={LOGO_PNG} width={218} height={150} alt="" />
        <div style={{ display: "flex", marginTop: 28, fontFamily: "PF", fontWeight: 700, fontSize: 84, color: GOLD }}>Max Property</div>
        <div style={{ display: "flex", marginTop: 26, fontFamily: body, fontWeight: w600, fontSize: 46, color: "#D8D2C4", textAlign: "center" }}>{spec.end.heading}</div>
        <div style={{ display: "flex", marginTop: 46, backgroundColor: "#1FA855", color: "#07140C", fontFamily: "PJ", fontWeight: 800, fontSize: 46, padding: "26px 54px", borderRadius: 28 }}>{spec.end.whatsapp}</div>
        {spec.end.ren ? <div style={{ display: "flex", marginTop: 40, fontFamily: body, fontWeight: w600, fontSize: 30, color: MUTED, textAlign: "center" }}>{spec.end.ren}</div> : null}
        <div style={{ display: "flex", marginTop: 20, fontFamily: "PJ", fontWeight: 800, fontSize: 44, color: GOLD }}>{spec.end.site}</div>
      </div>
    </div>
  );

  const res = new ImageResponse(element, { width: WIDTH, height: total, fonts: await fontsFor(spec.lang) });
  return { png: Buffer.from(await res.arrayBuffer()), layout };
}
