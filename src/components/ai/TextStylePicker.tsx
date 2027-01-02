"use client";

import { type CSSProperties } from "react";
import { fitHook, HOOK_ROOM, styleOf, TEXT_ANIMS, TEXT_STYLES, typeFrames, type TextAnimId, type TextStyle, type TextStyleId } from "@/lib/quickVideo/textStyles";
import { FPS, type VideoLang } from "@/lib/quickVideo/plan";

/*
| Choose the look and the movement of the hook, with a live preview drawn by the browser.
| It reads the same list as the video maker, so the video looks like the preview.
*/

type Props = {
  text: string;
  lang: VideoLang;
  photo: string | null;
  style: TextStyleId;
  anim: TextAnimId;
  /** The animation belongs to the hook: without a hook it is not offered. */
  moving: boolean;
  onStyle: (id: TextStyleId) => void;
  onAnim: (id: TextAnimId) => void;
};

const KEYFRAMES = `
@keyframes qv-pop{0%{transform:scale(.4)}60%{transform:scale(1.12)}100%{transform:scale(1)}}
@keyframes qv-slide{0%{transform:translateY(1.6em);opacity:0}60%{opacity:1}100%{transform:none;opacity:1}}
@keyframes qv-type{from{clip-path:inset(-20% 100% -20% -5%)}to{clip-path:inset(-20% -5% -20% -5%)}}
@keyframes qv-pulse{0%,100%{transform:scale(1)}25%{transform:scale(1.05)}75%{transform:scale(.95)}}
@keyframes qv-glow{0%,100%{filter:none}50%{filter:drop-shadow(0 0 .18em var(--qv-light)) drop-shadow(0 0 .4em var(--qv-light))}}
@media (prefers-reduced-motion:reduce){.qv-move{animation:none!important}}`;

const MOVE: Record<Exclude<TextAnimId, "type" | "none">, string> = {
  pop: "qv-pop .42s ease-out both",
  slide: "qv-slide .5s cubic-bezier(.2,.8,.2,1) both",
  pulse: "qv-pulse 1.2s ease-in-out infinite",
  glow: "qv-glow 1.5s ease-in-out infinite",
};

function letters(s: TextStyle): CSSProperties {
  const halo = s.halo?.em.map((em) => `0 ${s.halo!.drop ?? 0}em ${em * 2}em ${s.halo!.color}`).join(", ");
  return {
    color: s.fill,
    // the edge is painted first, so it stays outside the letters
    ...(s.edge ? { WebkitTextStroke: `${s.edge.em * 2}em ${s.edge.color}`, paintOrder: "stroke fill" } : {}),
    ...(halo ? { textShadow: halo } : {}),
  };
}

/** One line of words; gold is a second copy on top, because a browser paints a gradient under the edge. */
function Line({ line, s }: { line: string; s: TextStyle }) {
  return (
    <span className="relative inline-block whitespace-pre" style={letters(s)}>
      {line}
      {s.gradient && (
        <span aria-hidden className="absolute inset-0" style={{ WebkitTextStroke: "0", backgroundImage: s.gradient, backgroundClip: "text", WebkitBackgroundClip: "text", color: "transparent" }}>{line}</span>
      )}
    </span>
  );
}

export default function TextStylePicker({ text, lang, photo, style, anim, moving, onStyle, onAnim }: Props) {
  const s = styleOf(style);
  const classic = s.id === "classic";
  const fit = fitHook(text);
  const move = moving ? anim : "none";
  const total = Math.max(1, Array.from(fit.lines.join("")).length);
  const typing = typeFrames(text) / FPS;
  const font = classic && lang !== "zh" ? "Playfair Display, Georgia, serif" : "Plus Jakarta Sans, Noto Sans SC, system-ui, sans-serif";
  const starts = fit.lines.map((_, i) => (Array.from(fit.lines.slice(0, i).join("")).length / total) * typing);

  const tile = (on: boolean) => `min-h-12 rounded-lg border-2 ${on ? "border-[var(--copper)] ring-2 ring-[var(--copper)]" : "border-stone-200"}`;

  return (
    <div data-testid="text-style">
      <style>{KEYFRAMES}</style>

      {/* the preview: a slice of the video, measured in parts of its width (cqw) */}
      <div className="relative mx-auto aspect-[4/3] w-full max-w-md overflow-hidden rounded-lg bg-stone-800" style={{ containerType: "inline-size" }} data-testid="text-preview">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {photo && <img src={photo} alt="" className="absolute inset-0 h-full w-full object-cover" />}
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-black/30 to-black/70" />
        <div className="absolute inset-x-0 bottom-[6%] flex justify-center">
          <div
            key={`${style}-${move}-${text}`}
            className="qv-move"
            style={{
              fontFamily: font,
              fontWeight: 800,
              lineHeight: 1.2,
              textAlign: classic ? "left" : "center",
              fontSize: `${(fit.size / 1080) * 100}cqw`,
              maxWidth: `${(HOOK_ROOM.w / 1080) * 110}cqw`,
              ...(s.box ? { backgroundColor: s.box, padding: "0.16em 0.34em", borderRadius: "0.22em" } : {}),
              ...(classic ? { backgroundColor: "rgba(10,10,11,0.72)", border: "1px solid rgba(212,175,55,0.7)", padding: "0.3em 0.45em", borderRadius: "0.3em" } : {}),
              ...(move !== "none" && move !== "type" ? { animation: MOVE[move] } : {}),
              ["--qv-light" as string]: s.light,
            }}
          >
            {fit.lines.map((line, i) => (
              <div
                key={i}
                className="qv-move"
                style={move === "type" ? { animation: `qv-type ${(Array.from(line).length / total) * typing}s steps(${Math.max(2, Array.from(line).length)}) ${starts[i]}s both` } : undefined}
              >
                <Line line={line} s={s} />
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-4 gap-2" role="group" aria-label="Text style">
        {TEXT_STYLES.map((t) => (
          <button key={t.id} type="button" onClick={() => onStyle(t.id)} aria-pressed={style === t.id} aria-label={t.name} className={`${tile(style === t.id)} overflow-hidden bg-stone-700 pt-2`}>
            <span
              className="inline-block rounded px-1 text-xl font-extrabold leading-tight"
              style={{ backgroundColor: t.box, fontFamily: t.id === "classic" ? "Playfair Display, Georgia, serif" : undefined }}
            >
              <Line line="RM" s={t} />
            </span>
            <span className="mt-1 block bg-white py-1 text-xs font-bold text-stone-800">{t.name}</span>
          </button>
        ))}
      </div>

      {moving && (
        <>
          <p className="mt-3 text-sm font-bold text-stone-800">How the hook moves</p>
          <div className="mt-1 grid grid-cols-3 gap-2" role="group" aria-label="Text animation">
            {TEXT_ANIMS.map((a) => (
              <button key={a.id} type="button" onClick={() => onAnim(a.id)} aria-pressed={anim === a.id} className={`min-h-12 rounded-lg border text-sm font-bold ${anim === a.id ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 bg-white text-stone-800"}`}>{a.name}</button>
            ))}
          </div>
        </>
      )}
      <p className="mt-2 text-xs text-stone-500">Used for the hook and for the price on the facts card. The other house details stay plain so they are easy to read.</p>
    </div>
  );
}
