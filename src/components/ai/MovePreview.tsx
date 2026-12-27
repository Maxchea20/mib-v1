"use client";

import { useEffect, useRef, useState } from "react";
import { frameCss, previewPath, previewSeconds } from "@/lib/walkthrough/preview";
import type { Move, Strength } from "@/lib/walkthrough/models";

/*
|--------------------------------------------------------------------------
| FREE MOVE PREVIEW (no credits)
|--------------------------------------------------------------------------
|
| Plays the chosen camera move on the flat photo so you can judge the
| direction, how far it travels and how fast before paying for the AI clip.
| The AI clip adds real depth, so it will look smoother and more 3D.
|
*/
export default function MovePreview({ src, move, strength, seconds }: { src: string; move: Move; strength: Strength; seconds: number }) {
  const img = useRef<HTMLImageElement>(null);
  const anim = useRef<Animation | null>(null);
  const [playing, setPlaying] = useState(false);

  const play = () => {
    const el = img.current;
    if (!el || typeof el.animate !== "function") return;
    anim.current?.cancel();
    const p = previewPath(move, strength);
    // Each leg eases on its own, so a round trip slows at the turning point instead of snapping back.
    const frames = [p.from, ...(p.via ? [p.via] : []), p.to];
    const keys: Keyframe[] = frames.map((fr, i) => ({ ...frameCss(fr), easing: i < frames.length - 1 ? p.easing : "linear" }));
    const run = el.animate(keys, { duration: previewSeconds(seconds, p) * 1000, easing: "linear", fill: "forwards" });
    run.onfinish = () => setPlaying(false);
    anim.current = run;
    setPlaying(true);
  };

  // The parent gives this a new key whenever the move, strength or photo changes, so it starts fresh.
  useEffect(() => () => anim.current?.cancel(), []);

  return (
    <div className="mt-2 flex items-end gap-3">
      <div className="relative aspect-[9/16] h-48 overflow-hidden rounded-lg bg-black" data-testid="move-preview">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={img} src={src} alt="" className="h-full w-full object-cover will-change-transform" />
      </div>
      <div className="min-w-0 flex-1">
        <button type="button" onClick={play} className="min-h-11 w-full rounded-lg bg-stone-900 px-3 text-sm font-bold text-white">
          {playing ? "Play again" : "Play preview"} (free)
        </button>
        <p className="mt-1 text-xs text-stone-500">A simple zoom and slide on the flat photo, so you can see the direction, distance and speed. The AI clip adds depth, so it looks smoother and more 3D. Nothing is charged for this.</p>
      </div>
    </div>
  );
}
