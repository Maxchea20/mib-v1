"use client";

import { useState } from "react";
import { HOOK_STYLES } from "@/lib/hookPoster";
import { canMakeScene, needsOnSiteFrame, planScene } from "@/lib/sceneVideo";
import { LANGS, LENGTHS, avatarToolText, flowPrompt, sheetText, type Lang, type Scene, type Sheet } from "@/lib/director";

/*
| DIRECTOR SHEET. The AI writes the script and directs each scene (where you stand, what you point at, what you say).
| The video tool only has to make short scenes from your real photos, so one bad scene is redone alone.
| Nothing here makes a video or spends video credits.
*/

type Photo = { id: number; photo_type: string | null; image_url: string | null };
type ListingLike = { id?: number; property_photos?: Photo[] } & Record<string, unknown>;

const field = "min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 text-sm text-stone-900";
const chip = (on: boolean) => `min-h-10 rounded-full border px-4 text-sm font-semibold ${on ? "border-transparent bg-[var(--copper)] text-white" : "border-stone-300 bg-white text-stone-800"}`;
const btn = "min-h-10 rounded-lg border border-stone-300 bg-white px-3 text-xs font-bold text-stone-800";

type Clip = { state: "confirm" | "working" | "done" | "failed"; url?: string; error?: string; credits?: number; voice?: boolean };

/** The server sometimes answers with a web page (a crash or time-out) instead of JSON: say that plainly. */
async function readJson(res: Response): Promise<{ success?: boolean; error?: string; id?: string; url?: string; status?: string }> {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`The server stopped before it could answer (code ${res.status}). Nothing was charged that we know of. Check the Vercel logs for /api/ai/scene-video.`);
  }
}

const KIND_LABEL: Record<Scene["kind"], string> = { hook: "Hook poster", avatar: "You talk", photo: "Photo only", end: "Closing" };
const SIDE_LABEL = { none: "", left: "you on the left", right: "you on the right", center: "you in the centre" } as const;

export default function DirectorSheetTab({ listing }: { listing?: ListingLike | null }) {
  const photos = (listing?.property_photos ?? []).filter((p) => !!p.image_url).slice(0, 9);
  const [lang, setLang] = useState<Lang>("en");
  const [seconds, setSeconds] = useState<number>(30);
  const [style, setStyle] = useState("");
  const [topic, setTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [labels, setLabels] = useState<string[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const [copied, setCopied] = useState("");
  const [frames, setFrames] = useState<Record<number, { state: "working" | "done" | "failed"; url?: string; error?: string }>>({});
  const [clips, setClips] = useState<Record<number, Clip>>({});

  async function write() {
    if (busy) return;
    setBusy(true);
    setError("");
    setSheet(null);
    try {
      const res = await fetch("/api/ai/director", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ listing: listing ?? null, topic, lang, seconds, style }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Could not write the sheet.");
      setSheet(data.sheet);
      setLabels(data.photoLabels ?? []);
      setProblems(data.problems ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not write the sheet.");
    }
    setBusy(false);
  }

  async function copy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(""), 2000);
    } catch {
      setError("Could not copy. Select the text and copy it yourself.");
    }
  }

  function setClip(n: number, c: Clip) {
    setClips((cur) => ({ ...cur, [n]: c }));
  }

  /** "Put me on site": one picture of you standing at the real property. It becomes the video's first frame. */
  async function makeFrame(s: Scene, photoUrl: string, photoLabel: string) {
    setFrames((f) => ({ ...f, [s.n]: { state: "working" } }));
    try {
      const res = await fetch("/api/ai/scene-frame", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photoUrl, photoLabel, avatar: s.avatar, listingId: listing?.id }),
      });
      const data = await readJson(res);
      if (!res.ok || !data.success || !data.url) throw new Error(data.error || "Could not make the picture.");
      setFrames((f) => ({ ...f, [s.n]: { state: "done", url: data.url } }));
    } catch (e) {
      setFrames((f) => ({ ...f, [s.n]: { state: "failed", error: e instanceof Error ? e.message : "Could not make the picture." } }));
    }
  }

  /** Starts one scene with Runway, then asks every few seconds until the clip is ready. */
  async function makeScene(s: Scene, photoUrl: string, photoLabel: string, frameUrl?: string) {
    setClip(s.n, { state: "working" });
    try {
      const start = await fetch("/api/ai/scene-video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scene: s, photoUrl, photoLabel, frameUrl }),
      });
      const started = await readJson(start);
      if (!start.ok || !started.success) throw new Error(started.error || "Could not start.");
      for (let i = 0; i < 120; i++) {
        await new Promise((r) => setTimeout(r, 6000));
        const res = await fetch(`/api/ai/scene-video?id=${encodeURIComponent(started.id ?? "")}&listingId=${listing?.id ?? ""}`);
        const data = await readJson(res);
        if (!res.ok || !data.success) throw new Error(data.error || "Could not check the video.");
        if (data.status === "failed") throw new Error(data.error || "Runway could not make this scene.");
        if (data.status === "completed") {
          setClip(s.n, { state: "done", url: data.url });
          return;
        }
      }
      throw new Error("It is taking too long. Try again in a few minutes.");
    } catch (e) {
      setClip(s.n, { state: "failed", error: e instanceof Error ? e.message : "Could not make the scene." });
    }
  }

  const total = sheet ? sheet.scenes.reduce((a, s) => a + s.seconds, 0) : 0;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border bg-white p-4 shadow-sm sm:p-5">
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-stone-500">Director sheet</p>
        <p className="mb-3 text-sm text-stone-700">
          The AI writes the script and tells you, scene by scene, where you stand, what you point at and what you say. Scenes are short and the property is always your real photo, so you only redo the scene that goes wrong.
        </p>
        {!listing && (
          <>
            <label className="text-xs font-semibold text-stone-600">Topic</label>
            <input className={`${field} mb-3`} value={topic} maxLength={400} onChange={(e) => setTopic(e.target.value)} placeholder="For example: Freehold vs leasehold, or Light, medium and heavy industrial zones" />
          </>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-stone-500">Language</span>
          {LANGS.map((l) => <button key={l.id} type="button" className={chip(lang === l.id)} onClick={() => setLang(l.id)}>{l.label}</button>)}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-stone-500">Length</span>
          {LENGTHS.map((s) => <button key={s} type="button" className={chip(seconds === s)} onClick={() => setSeconds(s)}>{s} sec</button>)}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-stone-500">Hook</span>
          <button type="button" className={chip(style === "")} onClick={() => setStyle("")}>AI chooses</button>
          {HOOK_STYLES.map((s) => <button key={s.id} type="button" className={chip(style === s.id)} onClick={() => setStyle(s.id)}>{s.label}</button>)}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" disabled={busy || (!listing && !topic.trim())} onClick={() => void write()} className="min-h-12 rounded-lg bg-[var(--copper)] px-6 text-sm font-bold text-white disabled:opacity-50">
            {busy ? "Writing… about 20 seconds" : sheet ? "Write a new one" : "Write the director sheet"}
          </button>
          {error && <p className="text-sm text-red-700">{error}</p>}
        </div>
      </div>

      {sheet && (
        <>
          <div className="rounded-xl border bg-white p-4 shadow-sm sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-lg font-bold text-stone-900">{sheet.title || "Director sheet"}</p>
                <p className="text-xs text-stone-500">{sheet.scenes.length} scenes · {total} seconds</p>
              </div>
              <button type="button" className={btn} onClick={() => void copy("all", sheetText(sheet, labels))}>{copied === "all" ? "Copied" : "Copy the whole sheet"}</button>
            </div>
            {problems.length > 0 && (
              <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                Check these before you record or generate (the AI did not fully fix them):
                <ul className="mt-1 list-disc pl-5">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
              </div>
            )}
          </div>

          {sheet.scenes.map((s) => {
            const photo = s.photo ? photos[s.photo - 1] : null;
            const label = s.photo ? labels[s.photo - 1] ?? "" : "";
            return (
              <div key={s.n} className="rounded-xl border bg-white p-4 shadow-sm sm:p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-[var(--copper)] text-sm font-bold text-white">{s.n}</span>
                  <span className="text-sm font-bold text-stone-900">{KIND_LABEL[s.kind]}</span>
                  <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-semibold text-stone-700">{s.seconds}s</span>
                  {SIDE_LABEL[s.avatar] && <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-semibold text-stone-700">{SIDE_LABEL[s.avatar]}</span>}
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-[120px_1fr]">
                  <div>
                    {photo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={photo.image_url!} alt={label || "Photo"} className="h-24 w-full rounded-lg object-cover" />
                    ) : (
                      <div className="grid h-24 place-items-center rounded-lg border-2 border-dashed border-stone-300 px-2 text-center text-xs text-stone-500">{s.kind === "hook" ? "Hook poster (Hook tab)" : "Topic background"}</div>
                    )}
                    {s.photo && <p className="mt-1 text-xs text-stone-500">Photo {s.photo}{label ? ` · ${label}` : ""}</p>}
                  </div>
                  <div className="space-y-1.5 text-sm text-stone-800">
                    {s.cue && <p><b>You:</b> {s.cue}</p>}
                    {s.line && <p><b>Say:</b> “{s.line}”</p>}
                    {s.onScreen && <p><b>Words on screen:</b> {s.onScreen}</p>}
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" className={btn} onClick={() => void copy(`a${s.n}`, avatarToolText(s, label))}>{copied === `a${s.n}` ? "Copied" : "Copy for HeyGen-type tool"}</button>
                  {s.kind !== "hook" && <button type="button" className={btn} onClick={() => void copy(`f${s.n}`, flowPrompt(s, label))}>{copied === `f${s.n}` ? "Copied" : "Copy for Google Flow"}</button>}
                  {listing && photo && canMakeScene(s) && needsOnSiteFrame(s) && frames[s.n]?.state !== "working" && (
                    <button type="button" className="min-h-10 rounded-lg bg-[var(--copper)] px-3 text-xs font-bold text-white" onClick={() => void makeFrame(s, photo.image_url!, label)}>
                      {frames[s.n]?.state === "done" ? "Try another picture of me" : "1 · Put me on site"}
                    </button>
                  )}
                  {listing && photo && canMakeScene(s) && (!needsOnSiteFrame(s) || frames[s.n]?.state === "done") && (!clips[s.n] || clips[s.n].state === "failed" || clips[s.n].state === "done") && (
                    <button type="button" className="min-h-10 rounded-lg bg-[var(--copper)] px-3 text-xs font-bold text-white" onClick={() => setClip(s.n, { state: "confirm", credits: planScene(s).credits, voice: planScene(s).audio })}>
                      {clips[s.n]?.state === "done" ? "Make it again with Runway" : needsOnSiteFrame(s) ? "2 · Make the video with this picture" : "Make this scene with Runway"}
                    </button>
                  )}
                </div>
                {frames[s.n]?.state === "working" && <p className="mt-3 text-sm text-stone-700">Putting you at the property… about 30 to 60 seconds. This costs no Runway credits.</p>}
                {frames[s.n]?.state === "failed" && <p className="mt-3 text-sm text-red-700">{frames[s.n].error}</p>}
                {frames[s.n]?.state === "done" && frames[s.n].url && (
                  <div className="mt-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={frames[s.n].url} alt="You at the property" className="max-h-[420px] rounded-lg" />
                    <p className="mt-1 text-xs text-stone-500">Check: does it look like you, standing there for real, and is the property unchanged? If not, try another picture before you spend video credits.</p>
                  </div>
                )}
                {clips[s.n]?.state === "confirm" && (
                  <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                    This costs about <b>{clips[s.n].credits} Runway credits</b> (an estimate){clips[s.n].voice ? ", and the presenter speaks the line" : ", motion only, no voice"}. One scene only. Make it?
                    <div className="mt-2 flex gap-2">
                      <button type="button" className="min-h-10 rounded-lg bg-[var(--copper)] px-4 text-xs font-bold text-white" onClick={() => void makeScene(s, photo!.image_url!, label, frames[s.n]?.url)}>Yes, make it</button>
                      <button type="button" className={btn} onClick={() => setClip(s.n, { state: "failed" })}>Cancel</button>
                    </div>
                  </div>
                )}
                {clips[s.n]?.state === "working" && <p className="mt-3 text-sm text-stone-700">Making the scene… this takes 1 to 3 minutes. You can stay on this page.</p>}
                {clips[s.n]?.state === "failed" && clips[s.n].error && <p className="mt-3 text-sm text-red-700">{clips[s.n].error}</p>}
                {clips[s.n]?.state === "done" && clips[s.n].url && (
                  <div className="mt-3">
                    <video src={clips[s.n].url} controls playsInline className="max-h-[420px] rounded-lg bg-black" />
                    <p className="mt-1 text-xs text-stone-500">Saved to your storage. Check the property is unchanged, and the mouth matches the words, before you use it. <a className="font-semibold underline" href={clips[s.n].url} download target="_blank" rel="noreferrer">Download</a></p>
                  </div>
                )}
              </div>
            );
          })}

          <div className="rounded-xl border bg-white p-4 text-sm text-stone-800 shadow-sm sm:p-5">
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-stone-500">Before you spend credits</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>Make <b>one scene first</b> (scene 2), check it, then do the rest. Never generate the whole video in one go.</li>
              <li>Use a tool that lets you <b>upload the background</b> (HeyGen type) where you can. The property is then your real photo and nothing can be added to it.</li>
              <li>In Google Flow use the “Copy for Google Flow” text. It starts from your photo and forbids changes.</li>
            </ul>
            <p className="mb-2 mt-4 text-xs font-bold uppercase tracking-wider text-stone-500">If a scene goes wrong</p>
            <ul className="list-disc space-y-1 pl-5">
              <li><b>Mouth looks distorted:</b> shorten the line, or split it into two scenes, and redo that scene only.</li>
              <li><b>Something was added to the background:</b> use the upload-background method, or add “do not add anything” to the prompt and redo only that scene.</li>
              <li><b>Gesture looks odd:</b> change the cue to “look at camera” and redo.</li>
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
