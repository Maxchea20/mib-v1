"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import MovePreview from "@/components/ai/MovePreview";
import { MODELS, MOVE_IDS, MOVES, STRENGTHS, creditsFor, defaultMove, isMove, isStrength, modelDef, snapSeconds, type JoinStyle, type ModelId, type Move, type Strength } from "@/lib/walkthrough/models";
import { sortPhotos, type Photo } from "@/components/ai/QuickVideoTab";

/*
| AI WALKTHROUGH. Each chosen photo becomes a short camera-move clip made by Runway's AI, then the clips are
| joined. You pick the model and see the credits before anything is spent. The AI can invent small details while
| it moves, so watch every clip and make again any that changes the room.
*/

type Clip = { status: "idle" | "working" | "done" | "failed"; url?: string; error?: string; seconds?: number; model?: ModelId };
type Listing = { id: number; category?: string | null; property_photos?: Photo[] };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function WalkthroughTab({ listing }: { listing: Listing }) {
  const photos = useMemo(() => sortPhotos(listing.category, listing.property_photos ?? []), [listing]);
  const byId = useMemo(() => new Map(photos.map((p) => [p.id, p])), [photos]);

  const [chosen, setChosen] = useState<number[]>(() => photos.slice(0, 6).map((p) => p.id));
  const [moves, setMoves] = useState<Record<number, Move>>({});
  const [previewing, setPreviewing] = useState<number | null>(null);
  const [strengths, setStrengths] = useState<Record<number, Strength>>({});
  const [allStrength, setAllStrength] = useState<Strength>("normal");
  const [model, setModel] = useState<ModelId>("gen4_turbo");
  const [seconds, setSeconds] = useState(4);
  const [style, setStyle] = useState<JoinStyle>("cut");
  const [clips, setClips] = useState<Record<number, Clip>>({});
  const [running, setRunning] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [credits, setCredits] = useState<number | null>(null);
  const batch = useRef<string>("");
  const slots = useRef<Map<number, number>>(new Map());
  const stop = useRef(false);

  useEffect(() => {
    batch.current = crypto.randomUUID();
    fetch("/api/walkthrough/credits").then((r) => r.json()).then((j) => setCredits(typeof j.credits === "number" ? j.credits : null)).catch(() => {});
  }, []);

  const secs = snapSeconds(model, seconds);
  const per = creditsFor(model, secs);
  const todo = chosen.filter((id) => clips[id]?.status !== "done");
  const total = todo.length * per;
  const moveOf = (id: number): Move => moves[id] ?? defaultMove(chosen.indexOf(id));
  const strengthOf = (id: number): Strength => strengths[id] ?? allStrength;
  const slotOf = (id: number) => {
    if (!slots.current.has(id)) slots.current.set(id, slots.current.size + 1);
    return slots.current.get(id)!;
  };

  const patch = (id: number, c: Partial<Clip>) => setClips((s) => ({ ...s, [id]: { ...s[id], status: s[id]?.status ?? "idle", ...c } }));
  const toggle = (id: number) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length >= 12 ? c : [...c, id]));
  const shift = (id: number, d: -1 | 1) => setChosen((c) => { const i = c.indexOf(id); const j = i + d; if (i < 0 || j < 0 || j >= c.length) return c; const n = [...c]; [n[i], n[j]] = [n[j], n[i]]; return n; });

  async function makeOne(id: number): Promise<boolean> {
    const n = slotOf(id);
    patch(id, { status: "working", error: undefined, seconds: secs, model });
    try {
      const start = await fetch("/api/walkthrough/clip", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ propertyId: listing.id, photoId: id, model, move: moveOf(id), strength: strengthOf(id), seconds: secs }) });
      const s = await start.json();
      if (!start.ok) throw new Error(s.error || "Could not start the clip.");
      for (let i = 0; i < 120; i++) {
        await sleep(4000);
        const r = await fetch(`/api/walkthrough/clip?taskId=${s.taskId}&batch=${batch.current}&propertyId=${listing.id}&n=${n}`);
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Could not check the clip.");
        if (j.status === "done") { patch(id, { status: "done", url: j.url, seconds: s.seconds }); return true; }
        if (j.status === "failed") throw new Error(j.error || "Runway could not make this clip.");
      }
      throw new Error("The clip took too long. Try this photo again.");
    } catch (e) {
      patch(id, { status: "failed", error: e instanceof Error ? e.message : "The clip failed." });
      return false;
    }
  }

  async function makeAll(ids: number[]) {
    if (ids.length === 0) return;
    const cost = ids.length * per;
    const bal = credits !== null ? ` You have ${credits} credits.` : "";
    if (!window.confirm(`Make ${ids.length} clip${ids.length === 1 ? "" : "s"} with ${modelDef(model).label}? This uses about ${cost} Runway credits (${per} each).${bal} Clips are made one after another.`)) return;
    setError(""); setResult(null); stop.current = false; setRunning(true);
    for (const id of ids) {
      if (stop.current) break;
      const ok = await makeOne(id);
      if (!ok) setError("One clip failed. Nothing more is spent on it until you press Make again.");
      fetch("/api/walkthrough/credits").then((r) => r.json()).then((j) => setCredits(typeof j.credits === "number" ? j.credits : null)).catch(() => {});
    }
    setRunning(false);
  }

  const ready = chosen.filter((id) => clips[id]?.status === "done");

  async function join() {
    setError(""); setJoining(true);
    try {
      const res = await fetch("/api/walkthrough/join", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ propertyId: listing.id, batch: batch.current, style, clips: ready.map((id) => ({ n: slotOf(id), seconds: clips[id].seconds ?? secs })) }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Could not join the clips.");
      setResult(j.url);
      setClips({}); slots.current = new Map(); batch.current = crypto.randomUUID();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not join the clips.");
    } finally {
      setJoining(false);
    }
  }

  const box = "bg-white border rounded-xl shadow-sm p-4 sm:p-5";
  const cap = "mb-2 text-xs font-bold uppercase tracking-wide text-[var(--copper)]";
  const seg = (on: boolean) => `min-h-11 rounded-lg border px-3 text-sm font-bold ${on ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 bg-white text-stone-800"}`;
  const badge: Record<Clip["status"], string> = { idle: "", working: "Making…", done: "Ready", failed: "Failed" };

  if (photos.length === 0) return null;

  return (
    <div className="space-y-4" data-testid="walkthrough">
      <div className={box}>
        <h2 className="text-xl font-bold text-stone-900">AI walkthrough</h2>
        <p className="mt-1 text-sm text-stone-600">
          Each photo becomes a short camera move (walk in, pan, tilt, zoom) made by AI, then the clips are joined into one vertical video.
          This uses Runway credits. The AI can change small details while it moves, so watch every clip and make again any that changes the room.
        </p>
        {credits !== null && <p className="mt-2 text-sm font-semibold text-stone-800">Runway credits left: {credits}</p>}
      </div>

      <div className={box}>
        <p className={cap}>Model</p>
        <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Model">
          {MODELS.map((m) => (
            <button key={m.id} type="button" onClick={() => setModel(m.id)} aria-pressed={model === m.id} disabled={running} className={`rounded-lg border p-3 text-left ${model === m.id ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 bg-white text-stone-800"} disabled:opacity-60`}>
              <span className="block text-sm font-bold">{m.label} <span className="font-normal opacity-80">· {m.perSecond} credits a second</span></span>
              <span className="block text-xs opacity-80">{m.note}</span>
            </button>
          ))}
        </div>
        <p className={`${cap} mt-4`}>Length of each clip</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Clip length">
          {Array.from(new Set([3, 4, 6, 8].map((v) => snapSeconds(model, v)))).map((v) => (
            <button key={v} type="button" disabled={running} onClick={() => setSeconds(v)} aria-pressed={secs === v} className={seg(secs === v)}>{v} s</button>
          ))}
        </div>
        <p className={`${cap} mt-4`}>How much the camera moves (all photos)</p>
        <div className="grid grid-cols-3 gap-2" role="group" aria-label="Camera strength">
          {STRENGTHS.map((x) => (
            <button key={x.id} type="button" disabled={running} onClick={() => { setAllStrength(x.id); setStrengths({}); }} aria-pressed={allStrength === x.id} className={seg(allStrength === x.id)}>{x.label}</button>
          ))}
        </div>
        <p className="mt-1 text-xs text-stone-500">Strong asks for a much bigger move. It shows more of the room, but the AI is more likely to bend or invent parts of the building, so check every clip. You can also set it for one photo below.</p>
        <p className="mt-2 text-sm font-semibold text-stone-700" data-testid="cost">{per} credits per clip with {modelDef(model).label}.</p>
      </div>

      <div className={box}>
        <p className={cap}>Photos, in the order they appear</p>
        <p className="-mt-1 mb-3 text-xs text-stone-500">Make one clip at a time with the button under each photo, or all at once with the big button at the bottom. Finished clips are never made twice.</p>
        <ul className="space-y-3">
          {chosen.map((id, i) => {
            const p = byId.get(id);
            if (!p) return null;
            const c = clips[id];
            return (
              <li key={id} className="rounded-lg border border-stone-200 p-2">
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.image_url!} alt="" className="h-20 w-14 shrink-0 rounded object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-stone-900">{i + 1}. {p.photo_type || "Photo"}</p>
                    <select value={moveOf(id)} disabled={running} onChange={(e) => { const v = e.target.value; if (isMove(v)) setMoves((m) => ({ ...m, [id]: v })); }} aria-label="Camera move" className="mt-1 min-h-11 w-full rounded-lg border border-stone-300 bg-white px-2 text-sm">
                      {MOVE_IDS.map((m) => <option key={m} value={m}>{MOVES[m].label}</option>)}
                    </select>
                    <select value={strengthOf(id)} disabled={running} onChange={(e) => { const v = e.target.value; if (isStrength(v)) setStrengths((m) => ({ ...m, [id]: v })); }} aria-label="Camera strength" className="mt-1 min-h-11 w-full rounded-lg border border-stone-300 bg-white px-2 text-sm">
                      {STRENGTHS.map((x) => <option key={x.id} value={x.id}>{x.label} move</option>)}
                    </select>
                    {c && c.status !== "idle" && <p className={`mt-1 text-xs font-semibold ${c.status === "failed" ? "text-red-700" : c.status === "done" ? "text-green-700" : "text-stone-600"}`}>{badge[c.status]}{c.error ? `: ${c.error}` : ""}</p>}
                  </div>
                  <div className="flex shrink-0 flex-col gap-1">
                    <button type="button" onClick={() => shift(id, -1)} disabled={i === 0 || running} aria-label="Move up" className="h-9 w-9 rounded border border-stone-300 text-sm disabled:opacity-30">↑</button>
                    <button type="button" onClick={() => shift(id, 1)} disabled={i === chosen.length - 1 || running} aria-label="Move down" className="h-9 w-9 rounded border border-stone-300 text-sm disabled:opacity-30">↓</button>
                  </div>
                  <button type="button" onClick={() => toggle(id)} disabled={running} aria-label="Remove photo" className="h-11 w-11 shrink-0 rounded border border-stone-300 text-lg disabled:opacity-30">✕</button>
                </div>
                <button type="button" onClick={() => setPreviewing((v) => (v === id ? null : id))} aria-expanded={previewing === id} data-testid="preview-toggle" className="mt-2 min-h-11 w-full rounded-lg border border-stone-300 px-3 text-sm font-bold text-stone-800">
                  {previewing === id ? "Hide preview" : "Preview this move (free)"}
                </button>
                {previewing === id && p.image_url && <MovePreview key={`${id}-${moveOf(id)}-${strengthOf(id)}-${secs}`} src={p.image_url} move={moveOf(id)} strength={strengthOf(id)} seconds={secs} />}
                {c?.status === "done" && c.url && (
                  <div className="mt-2 flex items-end gap-3">
                    <video src={c.url} controls playsInline loop preload="metadata" className="h-48 rounded-lg bg-black" />
                    <button type="button" disabled={running} onClick={() => makeAll([id])} className="min-h-11 rounded-lg border border-stone-300 px-3 text-sm font-bold text-stone-800 disabled:opacity-50">Make this one again ({per} credits)</button>
                  </div>
                )}
                {(!c || c.status === "idle") && <button type="button" disabled={running} onClick={() => makeAll([id])} data-testid="make-one" className="mt-2 min-h-11 w-full rounded-lg border border-[var(--copper)] px-3 text-sm font-bold text-[var(--copper)] disabled:opacity-50">Make just this clip ({per} credits)</button>}
                {c?.status === "failed" && <button type="button" disabled={running} onClick={() => makeAll([id])} className="mt-2 min-h-11 rounded-lg border border-stone-300 px-3 text-sm font-bold text-stone-800 disabled:opacity-50">Try this one again ({per} credits)</button>}
              </li>
            );
          })}
        </ul>
        <p className={`${cap} mt-4`}>Add a photo</p>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {photos.filter((p) => !chosen.includes(p.id)).map((p) => (
            <button key={p.id} type="button" onClick={() => toggle(p.id)} disabled={running || chosen.length >= 12} aria-label={`Add ${p.photo_type || "photo"}`} className="relative h-16 w-24 shrink-0 overflow-hidden rounded-lg border-2 border-stone-200 disabled:opacity-40">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.image_url!} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      </div>

      <button type="button" onClick={() => makeAll(todo)} disabled={running || todo.length === 0} data-testid="make-clips" className="min-h-14 w-full rounded-xl bg-[var(--copper)] px-4 text-base font-bold text-white disabled:opacity-60">
        {running ? "Making clips… keep this page open" : todo.length === 0 ? "All clips are ready" : `Make all ${todo.length} remaining clip${todo.length === 1 ? "" : "s"} · about ${total} credits`}
      </button>
      {running && (
        <div className="text-center">
          <p className="text-sm text-stone-600">Clips are made one after another, about a minute each. Please keep this page open.</p>
          <button type="button" onClick={() => { stop.current = true; }} className="mt-2 min-h-11 px-3 text-sm font-semibold text-red-700 underline">Stop after this clip</button>
        </div>
      )}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-800 ring-1 ring-inset ring-red-200">{error}</p>}

      {ready.length > 0 && (
        <div className={box}>
          <p className={cap}>Join the clips</p>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Transition">
            <button type="button" onClick={() => setStyle("cut")} aria-pressed={style === "cut"} className={seg(style === "cut")}>Straight cuts</button>
            <button type="button" onClick={() => setStyle("fade")} aria-pressed={style === "fade"} className={seg(style === "fade")}>Soft cross-fade</button>
          </div>
          <button type="button" onClick={join} disabled={joining || running} data-testid="join" className="mt-3 min-h-14 w-full rounded-xl bg-stone-900 px-4 text-base font-bold text-white disabled:opacity-60">
            {joining ? "Joining… this can take a minute" : `Join ${ready.length} clip${ready.length === 1 ? "" : "s"} into one video (free)`}
          </button>
        </div>
      )}

      {result && (
        <div className={box} data-testid="walkthrough-result">
          <p className={cap}>Your walkthrough is ready</p>
          <video src={result} controls playsInline className="mx-auto max-h-[70vh] rounded-lg bg-black" />
          <p className="mt-2 text-sm text-stone-600">It is saved with your other videos (it appears in the list above after you reload this page) and in the <b>Share</b> tab.</p>
        </div>
      )}
    </div>
  );
}
