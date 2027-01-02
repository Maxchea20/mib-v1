"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { buildTimeline, cleanHook, cleanLabel, defaultLabel, factsCopy, hasFacts, hookCopy, MAX_HOOK, MAX_LABEL, MAX_PHOTOS, totalSeconds, type HookStyle, type Length, type VideoLang } from "@/lib/quickVideo/plan";
import type { TextAnimId, TextStyleId } from "@/lib/quickVideo/textStyles";
import TextStylePicker from "./TextStylePicker";
import type { ShareListing } from "@/lib/shareKit";
import { loanEstimate } from "@/site/loanEstimate";

/*
| QUICK VIDEO. Makes a vertical video from the listing's own photos: slow pans,
| the title / price / place, room labels and a Max Property closing card.
| Nothing is invented by AI, so the video always shows the property as it is.
*/

export type Photo = { id: number; photo_type: string | null; image_url: string | null };
type Listing = ShareListing & { headline?: string | null; property_photos?: Photo[] };
type Project = { id: string; final_video_url: string | null; completed_at: string | null };

/** Photo order: cover first, then the order MIB lists the photo types in. */
const ORDER: Record<string, string[]> = {
  Residential: ["Front House", "Living Room", "Kitchen", "Master Bedroom", "Bedroom 2", "Bedroom 3", "Bathroom", "Car Porch", "Backyard"],
  Commercial: ["Shop Front", "Interior", "Office Area", "Toilet", "Parking", "Road Frontage"],
  Industrial: ["Factory Front", "Main Gate", "Office", "Warehouse", "Production Area", "Loading Bay", "Electrical Room", "Compound", "Road Access"],
  Land: ["Front View", "Road Frontage", "Left Boundary", "Right Boundary", "Surrounding Area", "Drone View"],
};

export function sortPhotos(category: string | null | undefined, photos: Photo[]): Photo[] {
  const order = ORDER[category ?? ""] ?? [];
  const rank = (p: Photo) => {
    const i = order.indexOf(p.photo_type ?? "");
    return i === -1 ? 999 : i;
  };
  return photos.filter((p) => p.image_url).sort((a, b) => rank(a) - rank(b) || a.id - b.id);
}

export default function QuickVideoTab({ listing }: { listing: Listing }) {
  const photos = useMemo(() => sortPhotos(listing.category, listing.property_photos ?? []), [listing]);

  const [lang, setLang] = useState<VideoLang>("en");
  const [length, setLength] = useState<Length>("auto");
  const [showFacts, setShowFacts] = useState(true);
  const [showPrice, setShowPrice] = useState(true);
  const [showLoan, setShowLoan] = useState(true);
  const [showInfo, setShowInfo] = useState(true);
  const [hook, setHook] = useState<HookStyle>("question");
  const [hookEdit, setHookEdit] = useState<string | null>(null);
  const [textStyle, setTextStyle] = useState<TextStyleId>("classic");
  const [textAnim, setTextAnim] = useState<TextAnimId>("none");
  const [ideas, setIdeas] = useState<string[]>([]);
  const [seenIdeas, setSeenIdeas] = useState<string[]>([]);
  const [ideasBusy, setIdeasBusy] = useState(false);
  const [ideasError, setIdeasError] = useState("");
  // Changes whenever the ideas are cleared, so a slow answer in the old language is ignored.
  const ideasRun = useRef(0);
  const [chosen, setChosen] = useState<number[]>(() => photos.slice(0, 8).map((p) => p.id));
  const [labels, setLabels] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [past, setPast] = useState<Project[]>([]);
  const timer = useRef<number | null>(null);
  const [haveVertical, setHaveVertical] = useState<number[]>([]);
  const [useVertical, setUseVertical] = useState(true);
  const [vBusy, setVBusy] = useState(false);
  const [vNote, setVNote] = useState("");

  // The length is worked out from the number of photos, using the same plan as the server.
  const loanOk = loanEstimate(listing) !== null;
  const facts = factsCopy(listing, lang, showPrice);
  const factsOk = hasFacts(facts);
  const priceLine = facts.rows.find((r) => r.big)?.value ?? "";
  const autoHook = hookCopy(listing, lang, hook, showPrice);
  const hookLine = hook === "off" ? "" : cleanHook(hookEdit ?? autoHook, lang) || autoHook;
  const estimate = chosen.length > 0 ? totalSeconds(buildTimeline(chosen.length, [], { length, facts: showFacts && factsOk, loan: loanOk && showLoan, hook: hookLine !== "", anim: hookLine ? textAnim : "none" })) : 0;

  const byId = useMemo(() => new Map(photos.map((p) => [p.id, p])), [photos]);
  const labelOf = (p: Photo) => labels[p.id] ?? defaultLabel(p.photo_type, lang);

  function clearIdeas() {
    ideasRun.current += 1;
    setIdeas([]);
    setSeenIdeas([]);
    setIdeasBusy(false);
    setIdeasError("");
  }

  function pickLang(next: VideoLang) {
    setLang(next);
    setLabels({});
    setHookEdit(null);
    clearIdeas();
  }

  /** Ideas may contain the price, so a picked one is dropped when the price is switched on or off. */
  function pickShowPrice(next: boolean) {
    setShowPrice(next);
    if (hookEdit !== null && seenIdeas.includes(hookEdit)) setHookEdit(null);
    clearIdeas();
  }

  async function getIdeas() {
    const run = ++ideasRun.current;
    setIdeasBusy(true);
    setIdeasError("");
    try {
      const res = await fetch("/api/ai/hook-ideas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ listingId: listing.id, lang, showPrice, seen: seenIdeas }),
      });
      const data = await res.json().catch(() => ({}));
      if (run !== ideasRun.current) return;
      if (!res.ok || !Array.isArray(data.hooks)) throw new Error(data.error || "Could not get hook ideas.");
      setIdeas(data.hooks);
      setSeenIdeas((cur) => [...cur, ...data.hooks]);
    } catch (e) {
      if (run === ideasRun.current) setIdeasError(e instanceof Error ? e.message : "Could not get hook ideas.");
    } finally {
      if (run === ideasRun.current) setIdeasBusy(false);
    }
  }

  async function loadPast() {
    const { data } = await supabase
      .from("ai_video_projects")
      .select("id, final_video_url, completed_at")
      .eq("property_id", listing.id)
      .eq("status", "completed")
      .not("final_video_url", "is", null)
      .order("completed_at", { ascending: false })
      .limit(12);
    setPast((data as Project[]) ?? []);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadPast();
    return () => {
      if (timer.current) window.clearInterval(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listing.id]);

  const toggle = (id: number) =>
    setChosen((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= MAX_PHOTOS ? cur : [...cur, id]));

  const move = (id: number, delta: number) =>
    setChosen((cur) => {
      const i = cur.indexOf(id);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= cur.length) return cur;
      const next = [...cur];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  // which chosen photos already have a vertical copy
  const chosenKey = chosen.join(",");
  useEffect(() => {
    if (chosen.length === 0) return;
    let live = true;
    fetch("/api/photos/vertical", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "status", propertyId: listing.id, photoIds: chosen }),
    })
      .then((r) => r.json())
      .then((d) => live && Array.isArray(d.have) && setHaveVertical(d.have))
      .catch(() => {});
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosenKey, listing.id]);

  /** Makes the vertical copy of every chosen photo that has none, one at a time (each takes 20 to 50 seconds). */
  async function makeVertical(redo = false) {
    const todo = redo ? chosen : chosen.filter((id) => !haveVertical.includes(id));
    if (todo.length === 0) return;
    setError("");
    setVBusy(true);
    let made = 0, skipped = 0, failed = "";
    for (let i = 0; i < todo.length; i++) {
      setVNote(`Making vertical photo ${i + 1} of ${todo.length}. Please keep this page open.`);
      try {
        const res = await fetch("/api/photos/vertical", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "make", propertyId: listing.id, photoId: todo[i], force: redo }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Could not make the vertical photo.");
        if (data.status === "skipped") skipped++;
        else {
          made++;
          setHaveVertical((cur) => [...cur, todo[i]]);
        }
      } catch (e) {
        failed = e instanceof Error ? e.message : "Could not make the vertical photo.";
        break;
      }
    }
    setVBusy(false);
    setVNote(`${made} vertical photo${made === 1 ? "" : "s"} made${skipped ? `, ${skipped} could not be read` : ""}.`);
    if (failed) setError(failed);
  }

  async function make() {
    setError("");
    setResult(null);
    setBusy(true);
    setSeconds(0);
    timer.current = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    try {
      const res = await fetch("/api/video/quick", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          propertyId: listing.id,
          photoIds: chosen,
          labels: chosen.map((id) => cleanLabel(labelOf(byId.get(id)!))),
          lang,
          length,
          showPrice,
          showFacts,
          showLoan: loanOk && showLoan,
          showInfo,
          hook,
          hookText: hook === "off" ? "" : hookLine,
          textStyle,
          textAnim,
          vertical: useVertical,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "The video could not be made.");
      setResult(data.url as string);
      await loadPast();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The video could not be made.");
    } finally {
      if (timer.current) window.clearInterval(timer.current);
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!window.confirm("Delete this video? This cannot be undone.")) return;
    const res = await fetch(`/api/video/quick?projectId=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!res.ok) {
      setError("Could not delete the video.");
      return;
    }
    setPast((p) => p.filter((x) => x.id !== id));
  }

  const box = "bg-white border rounded-xl shadow-sm p-4 sm:p-5";
  const cap = "mb-2 text-xs font-bold uppercase tracking-wide text-[var(--copper)]";
  const seg = (on: boolean) =>
    `min-h-12 rounded-lg border text-sm font-bold ${on ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 bg-white text-stone-800"}`;

  return (
    <div className="space-y-4" data-testid="quick-video">
      <div className={box}>
        <h2 className="text-xl font-bold text-stone-900">Make a video</h2>
        <p className="mt-1 text-sm text-stone-600">
          A vertical video (TikTok, Instagram, Xiaohongshu) made from this listing&apos;s real photos, with the title, price,
          place and your contact. Nothing is made up by AI, so it shows the property exactly as it is.
        </p>
      </div>

      <div className={box}>
        <p className={cap}>Photos ({chosen.length} chosen, in this order)</p>
        {photos.length === 0 ? (
          <p className="text-sm text-stone-600">No photos yet. Add them in the Photos tab first.</p>
        ) : (
          <ul className="space-y-2">
            {chosen.map((id, i) => {
              const p = byId.get(id);
              if (!p) return null;
              return (
                <li key={id} className="flex items-center gap-3 rounded-lg border border-stone-200 p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.image_url!} alt="" className="h-14 w-20 shrink-0 rounded object-cover" loading="lazy" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs text-stone-500">{i === 0 ? "Opening photo (title card)" : p.photo_type || "Photo"}</p>
                    {i === 0 ? (
                      <p className="text-sm font-semibold text-stone-800">Shows the title, price and place</p>
                    ) : (
                      <input
                        value={labelOf(p)}
                        onChange={(e) => setLabels((l) => ({ ...l, [id]: e.target.value }))}
                        maxLength={MAX_LABEL}
                        placeholder="Label on screen (optional)"
                        aria-label="Label on screen"
                        className="h-10 w-full rounded-lg border border-stone-300 px-2 text-sm"
                      />
                    )}
                  </div>
                  <div className="flex flex-col gap-1">
                    <button type="button" onClick={() => move(id, -1)} disabled={i === 0} aria-label="Move up" className="h-9 w-9 rounded border border-stone-300 text-sm disabled:opacity-30">↑</button>
                    <button type="button" onClick={() => move(id, 1)} disabled={i === chosen.length - 1} aria-label="Move down" className="h-9 w-9 rounded border border-stone-300 text-sm disabled:opacity-30">↓</button>
                  </div>
                  <button type="button" onClick={() => toggle(id)} aria-label="Remove photo" className="h-11 w-11 shrink-0 rounded border border-stone-300 text-lg">✕</button>
                </li>
              );
            })}
          </ul>
        )}

        {photos.some((p) => !chosen.includes(p.id)) && (
          <>
            <p className={`${cap} mt-4`}>More photos (tap to add)</p>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {photos
                .filter((p) => !chosen.includes(p.id))
                .map((p) => (
                  <button key={p.id} type="button" onClick={() => toggle(p.id)} aria-label={`Add ${p.photo_type || "photo"}`} className="relative h-16 w-24 shrink-0 overflow-hidden rounded-lg border-2 border-stone-200">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.image_url!} alt="" className="h-full w-full object-cover" loading="lazy" />
                    <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-stone-900 text-xs text-white">+</span>
                  </button>
                ))}
            </div>
          </>
        )}
      </div>

      <div className={box}>
        <p className={cap}>Text on the video</p>
        <div className="grid grid-cols-3 gap-2" role="group" aria-label="Video language">
          <button type="button" onClick={() => pickLang("en")} aria-pressed={lang === "en"} className={seg(lang === "en")}>English</button>
          <button type="button" onClick={() => pickLang("ms")} aria-pressed={lang === "ms"} className={seg(lang === "ms")}>BM</button>
          <button type="button" onClick={() => pickLang("zh")} aria-pressed={lang === "zh"} className={seg(lang === "zh")}>中文</button>
        </div>
        <p className={`${cap} mt-4`}>Hook (the first 2 seconds)</p>
        <div className="grid grid-cols-4 gap-2" role="group" aria-label="Hook style">
          {([["off", "Off"], ["price", "Price"], ["question", "Question"], ["benefit", "Benefit"]] as const).map(([k, name]) => (
            <button key={k} type="button" onClick={() => { setHook(k); setHookEdit(null); }} aria-pressed={hook === k} className={seg(hook === k)}>{name}</button>
          ))}
        </div>
        {hook !== "off" && (
          <>
            <input
              type="text"
              value={hookEdit ?? autoHook}
              maxLength={MAX_HOOK}
              onChange={(e) => setHookEdit(e.target.value)}
              aria-label="Hook words"
              data-testid="hook-text"
              className="mt-2 min-h-12 w-full rounded border border-stone-300 px-3 text-base"
            />
            <p className="text-xs text-stone-500">Written from this listing&apos;s own details. You can change the words. It replaces the title card at the start.{hook === "price" && !showPrice ? " Price style needs “Show the price” turned on, so a question is used instead." : ""}</p>
            <button
              type="button"
              onClick={getIdeas}
              disabled={ideasBusy}
              data-testid="hook-ideas-go"
              className="mt-2 min-h-12 w-full rounded-lg border border-stone-300 bg-white px-4 text-sm font-bold text-stone-800 disabled:opacity-50"
            >
              {ideasBusy ? "Thinking… about 10 seconds" : ideas.length > 0 ? "✨ Give me 5 more" : "✨ Give me hook ideas"}
            </button>
            {ideasError && <p role="alert" className="mt-2 text-sm font-semibold text-red-800">{ideasError}</p>}
            {ideas.length > 0 && (
              <div className="mt-2 space-y-2" role="group" aria-label="Hook ideas" data-testid="hook-ideas">
                <p className="text-xs text-stone-500">Tap one to use it. You can still change the words above.</p>
                {ideas.map((idea) => (
                  <button
                    key={idea}
                    type="button"
                    onClick={() => setHookEdit(idea)}
                    aria-pressed={hookEdit === idea}
                    className={`min-h-12 w-full rounded-lg border px-3 py-2 text-left text-base ${hookEdit === idea ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 bg-white text-stone-800"}`}
                  >
                    {idea}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
        <p className={`${cap} mt-4`}>Text style (the hook and the price)</p>
        <TextStylePicker
          text={hookLine || priceLine || "Max Property"}
          lang={lang}
          photo={chosen.length > 0 ? byId.get(chosen[0])?.image_url ?? null : null}
          style={textStyle}
          anim={textAnim}
          moving={hookLine !== ""}
          onStyle={setTextStyle}
          onAnim={setTextAnim}
        />
        <p className={`${cap} mt-4`}>Vertical photos</p>
        <p className="text-xs text-stone-500">
          Wide photos are cropped to fit the tall screen. AI can instead change the photo to 9:16 and enhance its quality. The AI redraws the whole picture, so small details may differ from the real property. Check each one before you post. Each photo costs a little OpenAI credit.</p>
        <label className="mt-1 flex min-h-12 cursor-pointer items-center gap-3 text-sm font-bold">
          <input type="checkbox" checked={useVertical} onChange={(e) => setUseVertical(e.target.checked)} className="h-5 w-5 accent-[var(--copper)]" />
          Use vertical photos in the video (when made)
        </label>
        <button
          type="button"
          onClick={() => makeVertical(false)}
          disabled={vBusy || busy || chosen.every((id) => haveVertical.includes(id))}
          className="min-h-12 w-full rounded-lg border border-stone-300 bg-white px-4 text-sm font-bold text-stone-800 disabled:opacity-50"
        >
          {vBusy ? "Making…" : chosen.every((id) => haveVertical.includes(id)) ? "All chosen photos are vertical" : `Make vertical photos (${chosen.filter((id) => !haveVertical.includes(id)).length})`}
        </button>
        {haveVertical.length > 0 && (
          <button
            type="button"
            onClick={() => {
              if (window.confirm(`Remake all ${chosen.length} chosen vertical photos with the AI? The old vertical copies are replaced and this uses OpenAI credit.`)) makeVertical(true);
            }}
            disabled={vBusy || busy}
            className="min-h-12 w-full rounded-lg border border-stone-300 bg-white px-4 text-sm font-bold text-stone-800 disabled:opacity-50"
          >
            Remake all chosen vertical photos
          </button>
        )}
        {vNote && <p className="text-xs text-stone-600" role="status">{vNote}</p>}
        <p className={`${cap} mt-4`}>Length</p>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Length">
          <button type="button" onClick={() => setLength("auto")} aria-pressed={length === "auto"} className={seg(length === "auto")}>Auto (best)</button>
          <button type="button" onClick={() => setLength("short")} aria-pressed={length === "short"} className={seg(length === "short")}>Shorter</button>
        </div>
        <p className="mt-2 text-sm font-semibold text-stone-700" data-testid="estimate">
          {estimate > 0 ? `About ${Math.round(estimate)} seconds for ${chosen.length} photo${chosen.length === 1 ? "" : "s"}.` : "Choose at least one photo."}
        </p>
        <p className="text-xs text-stone-500">The photos come first and stay on screen longer; the facts and loan cards come at the end.</p>
        <label className="mt-3 flex min-h-12 cursor-pointer items-center gap-3 text-sm font-bold">
          <input type="checkbox" checked={showPrice} onChange={(e) => pickShowPrice(e.target.checked)} className="h-5 w-5 accent-[var(--copper)]" />
          Show the price on the video
        </label>
        <label className="flex min-h-12 cursor-pointer items-center gap-3 text-sm font-bold">
          <input type="checkbox" checked={showInfo} onChange={(e) => setShowInfo(e.target.checked)} className="h-5 w-5 accent-[var(--copper)]" />
          Show a fact on each photo (size, rooms, tenure, place)
        </label>
        <label className={`flex min-h-12 items-center gap-3 text-sm font-bold ${factsOk ? "cursor-pointer" : "opacity-50"}`}>
          <input type="checkbox" checked={showFacts && factsOk} disabled={!factsOk} onChange={(e) => setShowFacts(e.target.checked)} className="h-5 w-5 accent-[var(--copper)]" />
          Add a facts card (price, size, tenure, place)
        </label>
        <label className={`flex min-h-12 items-center gap-3 text-sm font-bold ${loanOk ? "cursor-pointer" : "opacity-50"}`}>
          <input type="checkbox" checked={showLoan && loanOk} disabled={!loanOk} onChange={(e) => setShowLoan(e.target.checked)} className="h-5 w-5 accent-[var(--copper)]" />
          Add a loan estimate card (down payment and monthly instalment)
        </label>
        {!loanOk && <p className="text-xs text-stone-500">The loan card is only for for-sale listings that have a price.</p>}
        {loanOk && showLoan && <p className="text-xs text-stone-500">Indicative only: it uses the standard percentage for this property type and 4.5% a year, and says it depends on bank approval.</p>}
        {!factsOk && <p className="text-xs text-stone-500">This listing needs at least two facts filled in (such as size and tenure) for the facts card.</p>}
      </div>

      <button
        type="button"
        onClick={make}
        disabled={busy || chosen.length === 0}
        data-testid="make-video"
        className="min-h-14 w-full rounded-xl bg-[var(--copper)] px-4 text-base font-bold text-white disabled:opacity-60"
      >
        {busy ? `Making your video… ${seconds}s` : "Make video"}
      </button>
      {busy && <p className="text-center text-sm text-stone-600">This takes about 20 to 40 seconds. Please keep this page open.</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-800 ring-1 ring-inset ring-red-200" data-testid="video-error">{error}</p>}

      {result && (
        <div className={box} data-testid="video-result">
          <p className={cap}>Your video is ready</p>
          <video src={result} controls playsInline className="mx-auto max-h-[70vh] rounded-lg bg-black" />
          <p className="mt-2 text-sm text-stone-600">Open the <b>Share</b> tab to post it on TikTok, Instagram or Xiaohongshu.</p>
        </div>
      )}

      {past.length > 0 && (
        <div className={box}>
          <p className={cap}>Earlier videos</p>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {past.map((v) => (
              <li key={v.id} className="space-y-1">
                <video src={v.final_video_url!} controls playsInline preload="metadata" className="aspect-[9/16] w-full rounded-lg bg-black object-cover" />
                <div className="flex items-center justify-between text-xs text-stone-500">
                  <span>{v.completed_at ? new Date(v.completed_at).toLocaleDateString("en-MY") : ""}</span>
                  <button type="button" onClick={() => remove(v.id)} className="min-h-9 px-2 font-semibold text-red-700 underline">Delete</button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
