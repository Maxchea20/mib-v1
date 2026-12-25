"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LANGS, spokenUnits, maxUnits, type Lang, type Scene } from "@/lib/director";
import { planScene } from "@/lib/sceneVideo";
import { defaultMove, MOVE_IDS, MOVES, previewTransforms, type CameraMove } from "@/lib/videoA/cameraMove";
import { cleanVoice, DEFAULT_VOICE, VOICE_MODELS, VOICE_STYLES, type VoiceSettings } from "@/lib/videoA/voiceStyle";

/*
| VIDEO A (Property Reel & Walkthrough): pick a listing, check your presenter photos, choose and order the photos,
| let the AI director write the storyboard and script, edit them, create the production, make each scene (saved
| one by one), then press "Merge all scenes" to join them in order into the final MP4.
*/

type Photo = { id: number; photo_type: string | null; image_url: string | null };
export type StudioListing = { id: number; title?: string | null; headline?: string | null; area?: string | null; city?: string | null; price?: number | string | null; status?: string | null; property_photos?: Photo[] } & Record<string, unknown>;
type Picked = { id: number; label: string };
type SceneRow = { id: string; n: number; spec: Scene & { photoId: number; photoLabel: string; voiceover?: boolean }; status: string; stage: string | null; frame_url: string | null; error_message: string | null; clip_url: string | null; has_voice?: boolean };
type Job = { id: string; status: string; storyboard: { title?: string }; final_video_url: string | null; error_message: string | null; created_at: string; scenes: SceneRow[] };

const field = "min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 text-sm text-stone-900";
const card = "rounded-xl border bg-white p-4 shadow-sm sm:p-5";
const btn = "min-h-10 rounded-lg border border-stone-300 bg-white px-3 text-xs font-bold text-stone-800 disabled:opacity-50";
const primary = "min-h-11 rounded-lg bg-[var(--copper)] px-5 text-sm font-bold text-white disabled:opacity-50";
const chip = (on: boolean) => `min-h-10 rounded-full border px-4 text-sm font-semibold ${on ? "border-transparent bg-[var(--copper)] text-white" : "border-stone-300 bg-white text-stone-800"}`;
const label = (l: StudioListing) => [l.title || l.headline || `Listing ${l.id}`, [l.area, l.city].filter(Boolean).join(", ")].filter(Boolean).join(" · ");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function api<T = Record<string, unknown>>(url: string, init?: RequestInit): Promise<T & { error?: string }> {
  const res = await fetch(url, init);
  const text = await res.text();
  try {
    const data = JSON.parse(text);
    if (!res.ok && !data.error) data.error = `Server said ${res.status}`;
    return data;
  } catch {
    return { error: `The server stopped before it could answer (code ${res.status}). Check the Vercel logs.` } as T & { error?: string };
  }
}

const STATUS_TEXT: Record<string, string> = { pending: "Waiting", processing: "Working", completed: "Saved", failed: "Failed", merged: "Merged" };

export default function VideoAStudio({ listings, initialId = null }: { listings: StudioListing[]; initialId?: number | null }) {
  const [id, setId] = useState<number | null>(initialId && listings.some((l) => l.id === initialId) ? initialId : null);
  const [search, setSearch] = useState("");
  const listing = listings.find((l) => l.id === id) ?? null;
  const q = search.trim().toLowerCase();
  const shown = (q ? listings.filter((l) => label(l).toLowerCase().includes(q)) : listings).slice(0, 40);

  return (
    <div className="space-y-4">
      <div className={card}>
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-stone-500">1 · Property</p>
        {listing ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-stone-900">{label(listing)}</p>
            <button type="button" className={btn} onClick={() => setId(null)}>Change listing</button>
          </div>
        ) : (
          <>
            <input className={`${field} mb-2`} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by title or taman" />
            <div className="max-h-64 space-y-1.5 overflow-y-auto">
              {shown.map((l) => (
                <button key={l.id} type="button" onClick={() => setId(l.id)} className="flex w-full items-center justify-between gap-3 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-left text-sm">
                  <span className="min-w-0 truncate font-semibold text-stone-900">{label(l)}</span>
                  <span className="flex-none text-xs text-stone-500">{l.status ?? ""}</span>
                </button>
              ))}
              {shown.length === 0 && <p className="text-sm text-stone-600">No listing matches.</p>}
            </div>
          </>
        )}
      </div>
      <Presenter />
      <PresenterVoice />
      {listing && <Production key={listing.id} listing={listing} />}
    </div>
  );
}

/* ------------------------------------------------------------ presenter */

function Presenter() {
  const [photos, setPhotos] = useState<{ path: string; url: string | null }[]>([]);
  const [max, setMax] = useState(5);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const d = await api<{ photos: { path: string; url: string | null }[]; max: number }>("/api/video-a/presenter");
    if (d.error) setError(d.error + (d.error.includes("presenter") ? " Run the Video A SQL file first." : ""));
    else { setPhotos(d.photos ?? []); setMax(d.max ?? 5); }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true); setError("");
    const form = new FormData();
    form.append("file", file);
    const d = await api("/api/video-a/presenter", { method: "POST", body: form });
    if (d.error) setError(d.error);
    await load();
    setBusy(false);
  }
  async function remove(path: string) {
    setBusy(true);
    await api(`/api/video-a/presenter?path=${encodeURIComponent(path)}`, { method: "DELETE" });
    await load();
    setBusy(false);
  }

  return (
    <div className={card}>
      <p className="mb-1 text-xs font-bold uppercase tracking-wider text-stone-500">2 · Presenter (you)</p>
      <p className="mb-3 text-sm text-stone-700">Your reference photos, kept private. Use clear photos of your face from the front and a little to each side, in the clothes you want in the video. {photos.length === 0 && "Until you add some, a built-in photo of you is used."}</p>
      <div className="flex flex-wrap gap-3">
        {photos.map((p) => (
          <div key={p.path} className="w-24">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {p.url ? <img src={p.url} alt="Presenter reference" className="h-32 w-24 rounded-lg object-cover" /> : <div className="h-32 w-24 rounded-lg bg-stone-100" />}
            <button type="button" className={`${btn} mt-1 w-full`} disabled={busy} onClick={() => void remove(p.path)}>Delete</button>
          </div>
        ))}
        {photos.length < max && (
          <label className="grid h-32 w-24 cursor-pointer place-items-center rounded-lg border-2 border-dashed border-stone-300 text-center text-xs font-semibold text-stone-600">
            {busy ? "Saving…" : "+ Add photo"}
            <input type="file" accept="image/*" className="hidden" disabled={busy} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
        )}
      </div>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}

/* ----------------------------------------------------------- your voice */

/** Live preview of a camera move on the real photo. Free: it only moves the picture in the browser. */
function MovePreview({ src, move, seconds }: { src: string; move: CameraMove; seconds: number }) {
  const ref = useRef<HTMLImageElement>(null);
  const [run, setRun] = useState(0);
  const W = 108, H = 192;
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof el.animate !== "function") return;
    const { from, to } = previewTransforms(move, W, H);
    const a = el.animate([{ transform: from }, { transform: to }], { duration: Math.max(2, seconds) * 1000, easing: "ease-in-out", fill: "forwards" });
    return () => a.cancel();
  }, [move, seconds, run]);
  return (
    <div className="flex-none">
      <div className="overflow-hidden rounded-lg bg-black" style={{ width: W, height: H }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={ref} src={src} alt="" style={{ width: W, height: H, objectFit: "cover", transformOrigin: "0 0" }} />
      </div>
      <button type="button" className="mt-1 w-full text-xs font-semibold text-stone-600 underline" onClick={() => setRun((n) => n + 1)}>Replay</button>
    </div>
  );
}

const VOICE_KEY = "mib-voice-settings";
function loadVoiceSettings(): VoiceSettings {
  try { return cleanVoice(JSON.parse(window.localStorage.getItem(VOICE_KEY) ?? "null")); } catch { return DEFAULT_VOICE; }
}

function PresenterVoice() {
  const [voice, setVoice] = useState<{ id: string; status: string } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [text, setText] = useState("Welcome to this property in Ipoh. I am Max Chea, and I will show you around.");
  const [test, setTest] = useState<{ state: "idle" | "working" | "done" | "failed"; note?: string; url?: string }>({ state: "idle" });

  const load = useCallback(async () => {
    const d = await api<{ voice: { id: string; status: string } | null }>("/api/video-a/voice");
    if (d.error) setError(d.error);
    else setVoice(d.voice);
    setLoaded(true);
    return d.voice ?? null;
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  const ready = voice?.status === "READY";
  useEffect(() => {
    if (!voice || ready || voice.status === "FAILED") return;
    const t = setTimeout(() => { void load(); }, 6000);
    return () => clearTimeout(t);
  }, [voice, ready, load]);

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true); setError("");
    const form = new FormData();
    form.append("file", file);
    const d = await api("/api/video-a/voice", { method: "POST", body: form });
    if (d.error) setError(d.error);
    await load();
    setBusy(false);
  }
  async function remove() {
    setBusy(true); setError("");
    const d = await api("/api/video-a/voice", { method: "DELETE" });
    if (d.error) setError(d.error);
    setTest({ state: "idle" });
    await load();
    setBusy(false);
  }
  async function tryVoice() {
    setTest({ state: "working", note: "Preparing your talking avatar…" });
    try {
      const a = await api<{ avatar: { id: string; status: string } }>("/api/video-a/voice/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "avatar" }) });
      if (a.error) throw new Error(a.error);
      const avatarId = a.avatar.id;
      for (let i = 0; i < 60; i++) {
        const s = await api<{ status: string; error?: string }>(`/api/video-a/voice/test?avatar=${avatarId}`);
        if (s.error) throw new Error(s.error);
        if (s.status === "READY") break;
        if (s.status === "FAILED") throw new Error("Runway could not build the avatar from your photo. Try a clearer front-facing photo.");
        await sleep(5000);
      }
      setTest({ state: "working", note: "Making the talking video in your voice…" });
      const v = await api<{ taskId: string }>("/api/video-a/voice/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "video", avatarId, text }) });
      if (v.error) throw new Error(v.error);
      for (let i = 0; i < 90; i++) {
        await sleep(6000);
        const s = await api<{ status: string; url?: string; error?: string }>(`/api/video-a/voice/test?task=${v.taskId}`);
        if (s.error) throw new Error(s.error);
        if (s.status === "failed") throw new Error("Runway could not make the video.");
        if (s.status === "done" && s.url) { setTest({ state: "done", url: s.url }); return; }
      }
      throw new Error("It is taking too long. Try again in a few minutes.");
    } catch (e) {
      setTest({ state: "failed", note: e instanceof Error ? e.message : "The test failed." });
    }
  }

  return (
    <div className={card}>
      <p className="mb-1 text-xs font-bold uppercase tracking-wider text-stone-500">2b · Your voice</p>
      <p className="mb-3 text-sm text-stone-700">Upload one recording of you speaking naturally (30 seconds to 2 minutes, quiet room, no music). Runway learns your voice from it. It is kept private.</p>
      {!loaded && <p className="text-sm text-stone-500">Checking…</p>}
      {loaded && !voice && (
        <label className={`${primary} inline-flex cursor-pointer items-center`}>
          {busy ? "Uploading…" : "Upload my voice recording"}
          <input type="file" accept="audio/*,video/mp4" className="hidden" disabled={busy} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      )}
      {voice && (
        <div className="space-y-3">
          <p className="text-sm">Your voice: <b className={ready ? "text-green-700" : "text-stone-700"}>{ready ? "Ready" : voice.status === "FAILED" ? "Failed" : "Learning… (a minute or two)"}</b></p>
          {ready && (
            <>
              <textarea className={`${field} py-2`} rows={2} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} />
              <div className="flex flex-wrap gap-2">
                <button type="button" className={primary} disabled={test.state === "working" || !text.trim()} onClick={() => void tryVoice()}>{test.state === "working" ? "Working…" : "Try my voice"}</button>
                <button type="button" className={btn} disabled={busy || test.state === "working"} onClick={() => void remove()}>Delete my voice</button>
              </div>
              <p className="text-xs text-stone-500">The test uses your first presenter photo and costs a few Runway credits. Judge two things: does it sound like you, and does the mouth match?</p>
              <VoiceLab />
            </>
          )}
          {!ready && <button type="button" className={btn} disabled={busy} onClick={() => void remove()}>Delete and start again</button>}
          {test.state === "working" && <p className="text-sm text-stone-700">{test.note} This takes a minute or two. Keep this page open.</p>}
          {test.state === "failed" && <p className="text-sm text-red-700">{test.note}</p>}
          {test.state === "done" && test.url && <video src={test.url} controls playsInline className="max-h-[420px] rounded-lg bg-black" />}
        </div>
      )}
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}

/* ----------------------------------------------------------- voice lab */

function VoiceLab() {
  const [v, setV] = useState<VoiceSettings>(DEFAULT_VOICE);
  const [line, setLine] = useState("Look at this! A big, bright factory in Ipoh, ready for your business. Message me today for a viewing.");
  const [state, setState] = useState<{ s: "idle" | "working" | "done" | "failed"; note?: string; url?: string }>({ s: "idle" });
  const [saved, setSaved] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setV(loadVoiceSettings()); }, []);
  const change = (p: Partial<VoiceSettings>) => { setV((x) => ({ ...x, ...p })); setSaved(false); };

  function save() { window.localStorage.setItem(VOICE_KEY, JSON.stringify(v)); setSaved(true); }
  async function play() {
    setState({ s: "working", note: "Making the sample…" });
    try {
      const d = await api<{ taskId: string }>("/api/video-a/voice/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "sample", text: line, settings: v }) });
      if (d.error) throw new Error(d.error);
      for (let i = 0; i < 40; i++) {
        await sleep(3000);
        const t = await api<{ status: string; url?: string }>(`/api/video-a/voice/test?task=${d.taskId}`);
        if (t.error) throw new Error(t.error);
        if (t.status === "failed") throw new Error("Runway could not make the sample.");
        if (t.status === "done" && t.url) { setState({ s: "done", url: t.url }); return; }
      }
      throw new Error("It is taking too long. Try again.");
    } catch (e) {
      setState({ s: "failed", note: e instanceof Error ? e.message : "The sample failed." });
    }
  }

  return (
    <div className="rounded-lg border border-stone-200 p-3">
      <p className="mb-2 text-xs font-bold uppercase tracking-wider text-stone-500">Voice lab</p>
      <p className="mb-2 text-xs text-stone-500">Try a model and a style, listen, then save what you like. New productions use your saved choice. Each sample costs a few Runway credits.</p>
      <label className="mb-2 block text-xs text-stone-600">Voice model
        <select className={`${field} mt-1`} value={v.model} onChange={(e) => change({ model: e.target.value as VoiceSettings["model"] })}>
          {VOICE_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
      </label>
      <p className="text-xs text-stone-600">Style</p>
      <div className="mb-2 mt-1 flex flex-wrap gap-2">
        {VOICE_STYLES.map((s) => <button key={s.id} type="button" className={chip(v.style === s.id)} onClick={() => change({ style: s.id })}>{s.label}</button>)}
      </div>
      <label className="mb-2 block text-xs text-stone-600">Speed: {v.speed.toFixed(2)}×
        <input type="range" min={0.9} max={1.25} step={0.05} value={v.speed} onChange={(e) => change({ speed: Number(e.target.value) })} className="mt-1 w-full" />
      </label>
      <textarea className={`${field} py-2`} rows={2} maxLength={300} value={line} onChange={(e) => setLine(e.target.value)} />
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className={primary} disabled={state.s === "working" || !line.trim()} onClick={() => void play()}>{state.s === "working" ? "Working…" : "Play sample"}</button>
        <button type="button" className={btn} onClick={save}>{saved ? "Saved ✓" : "Use these settings"}</button>
      </div>
      {v.style !== "calm" && !VOICE_MODELS.find((m) => m.id === v.model)?.tags && <p className="mt-2 text-xs text-amber-800">Styles only change the voice on the Expressive models. Pick Expressive v3 or v4 to hear the difference.</p>}
      {state.s === "failed" && <p className="mt-2 text-sm text-red-700">{state.note}</p>}
      {state.s === "working" && <p className="mt-2 text-sm text-stone-700">{state.note} Keep this page open.</p>}
      {state.s === "done" && state.url && <audio src={state.url} controls autoPlay className="mt-2 w-full" />}
      <p className="mt-2 text-xs text-stone-500">If you hear the style word read aloud, for example &quot;excited&quot;, that model does not support styles for your voice. Choose Standard instead.</p>
    </div>
  );
}

/* ----------------------------------------------------------- production */

function Production({ listing }: { listing: StudioListing }) {
  const allPhotos = (listing.property_photos ?? []).filter((p) => !!p.image_url);
  const [picked, setPicked] = useState<Picked[]>(() => allPhotos.slice(0, 8).map((p) => ({ id: p.id, label: p.photo_type ?? "" })));
  const [lang, setLang] = useState<Lang>("en");
  const [seconds, setSeconds] = useState(45);
  const [myVoice, setMyVoice] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [sheet, setSheet] = useState<{ title: string; scenes: Scene[] } | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [usedPhotos, setUsedPhotos] = useState<Picked[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const running = useRef(false);
  const [working, setWorking] = useState<Record<string, boolean>>({});
  const [sceneError, setSceneError] = useState<Record<string, string>>({});

  const loadJobs = useCallback(async () => {
    const d = await api<{ jobs: Job[] }>(`/api/video-a/jobs?propertyId=${listing.id}`);
    if (d.error) setError(d.error + (d.error.includes("video_a") ? " Run the Video A SQL file first." : ""));
    else setJobs(d.jobs ?? []);
  }, [listing.id]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void loadJobs(); }, [loadJobs]);

  const photoOf = (pid: number) => allPhotos.find((p) => p.id === pid);
  const toggle = (p: Photo) => setPicked((cur) => (cur.some((x) => x.id === p.id) ? cur.filter((x) => x.id !== p.id) : [...cur, { id: p.id, label: p.photo_type ?? "" }]));
  const move = (i: number, d: number) => setPicked((cur) => { const j = i + d; if (j < 0 || j >= cur.length) return cur; const a = [...cur]; [a[i], a[j]] = [a[j], a[i]]; return a; });
  const setLabel = (pid: number, v: string) => setPicked((cur) => cur.map((x) => (x.id === pid ? { ...x, label: v } : x)));

  async function writeStoryboard() {
    setBusy("story"); setError(""); setSheet(null);
    const d = await api<{ sheet: { title: string; scenes: Scene[] }; photos: Picked[]; problems: string[] }>("/api/video-a/storyboard", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ propertyId: listing.id, photos: picked, lang, seconds }) });
    if (d.error) setError(d.error);
    else { setSheet({ ...d.sheet, scenes: d.sheet.scenes.map((x: Scene, i: number) => ({ ...x, move: x.move ?? defaultMove(i, x.kind !== "photo"), mode: x.mode ?? (x.kind !== "photo" ? "ai" : "simple") })) }); setUsedPhotos(d.photos); setProblems(d.problems ?? []); }
    setBusy("");
  }
  function editScene(i: number, patch: Partial<Scene>) {
    setSheet((s) => (s ? { ...s, scenes: s.scenes.map((x, k) => (k === i ? { ...x, ...patch } : x)) } : s));
  }
  async function createProduction() {
    if (!sheet) return;
    setBusy("create"); setError("");
    const d = await api("/api/video-a/jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ propertyId: listing.id, sheet, photos: usedPhotos, voiceover: myVoice, voiceSettings: loadVoiceSettings() }) });
    if (d.error) setError(d.error);
    else { setSheet(null); await loadJobs(); }
    setBusy("");
  }

  async function step(sceneId: string, body: Record<string, unknown> = {}) {
    return api<{ status: string; stage: string | null; needsApproval?: boolean; failed?: boolean; saved?: boolean }>(`/api/video-a/scenes/${sceneId}/step`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }
  /** Moves one scene forward until it is saved, fails, or needs your OK on the on-site picture. Shows what happens. */
  async function drive(sceneId: string, body: Record<string, unknown> = {}) {
    setWorking((w) => ({ ...w, [sceneId]: true }));
    setSceneError((e) => ({ ...e, [sceneId]: "" }));
    let first = true;
    try {
      for (let i = 0; i < 150; i++) {
        const r = await step(sceneId, first ? body : { ...body, retry: false });
        first = false;
        await loadJobs();
        if (r.error) { setSceneError((e) => ({ ...e, [sceneId]: r.error as string })); return; }
        if (r.status === "completed" || r.status === "failed" || r.status === "merged" || r.needsApproval) return;
        await sleep(6000);
      }
      setSceneError((e) => ({ ...e, [sceneId]: "It is taking too long. Press the button again to keep checking." }));
    } finally {
      setWorking((w) => ({ ...w, [sceneId]: false }));
    }
  }
  const needsVoice = (s: SceneRow) => !!s.spec.voiceover && !!s.spec.line && s.spec.avatar !== "none";
  async function makeVoices(job: Job) {
    if (running.current) return;
    running.current = true; setBusy("voice"); setError("");
    for (const s of job.scenes.filter((x) => needsVoice(x) && !x.has_voice)) {
      setWorking((w) => ({ ...w, [s.id]: true }));
      const d = await api(`/api/video-a/scenes/${s.id}/voice`, { method: "POST" });
      setWorking((w) => ({ ...w, [s.id]: false }));
      if (d.error) { setSceneError((e) => ({ ...e, [s.id]: d.error as string })); break; }
      setSceneError((e) => ({ ...e, [s.id]: "" }));
      await loadJobs();
    }
    running.current = false; setBusy("");
  }
  async function runAll(job: Job) {
    if (running.current) return;
    running.current = true; setBusy("run"); setError("");
    const todo = job.scenes.filter((s) => s.status !== "completed" && s.status !== "merged").map((s) => s.id);
    let next = 0;
    const worker = async () => { while (next < todo.length) { const sid = todo[next++]; await drive(sid); } };
    await Promise.all([worker(), worker(), worker()]);
    running.current = false; setBusy("");
  }
  async function merge(job: Job) {
    setBusy("merge"); setError("");
    const d = await api(`/api/video-a/jobs/${job.id}/merge`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ retry: job.status === "merging" }) });
    if (d.error) setError(d.error);
    await loadJobs();
    setBusy("");
  }

  return (
    <>
      <div className={card}>
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-stone-500">3 · Photos (choose and put in order)</p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {allPhotos.map((p) => {
            const idx = picked.findIndex((x) => x.id === p.id);
            return (
              <button key={p.id} type="button" onClick={() => toggle(p)} className={`relative overflow-hidden rounded-lg border-2 text-left ${idx >= 0 ? "border-[var(--copper)]" : "border-stone-200 opacity-60"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.image_url!} alt={p.photo_type ?? "Photo"} className="h-24 w-full object-cover" />
                {idx >= 0 && <span className="absolute left-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-[var(--copper)] text-xs font-bold text-white">{idx + 1}</span>}
              </button>
            );
          })}
        </div>
        {picked.length > 0 && (
          <div className="mt-3 space-y-1.5">
            <p className="text-xs text-stone-500">Order and what each photo shows (the AI uses this):</p>
            {picked.map((p, i) => (
              <div key={p.id} className="flex items-center gap-2">
                <span className="w-5 text-xs font-bold text-stone-500">{i + 1}</span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photoOf(p.id)?.image_url ?? ""} alt="" className="h-10 w-10 rounded object-cover" />
                <input className={`${field} !min-h-9`} value={p.label} onChange={(e) => setLabel(p.id, e.target.value)} placeholder="Exterior, living room, kitchen, bedroom, factory floor…" />
                <button type="button" className={btn} onClick={() => move(i, -1)}>↑</button>
                <button type="button" className={btn} onClick={() => move(i, 1)}>↓</button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className={card}>
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-stone-500">4 · Storyboard and script</p>
        <div className="flex flex-wrap items-center gap-2">
          {LANGS.map((l) => <button key={l.id} type="button" className={chip(lang === l.id)} onClick={() => setLang(l.id)}>{l.label}</button>)}
          {[45, 60].map((s) => <button key={s} type="button" className={chip(seconds === s)} onClick={() => setSeconds(s)}>{s} sec</button>)}
        </div>
        <button type="button" className={`${primary} mt-3`} disabled={busy !== "" || picked.length < 3} onClick={() => void writeStoryboard()}>{busy === "story" ? "Writing… about 30 seconds" : sheet ? "Write a new storyboard" : "Write the storyboard and script"}</button>
        {picked.length < 3 && <p className="mt-1 text-xs text-stone-500">Choose at least 3 photos.</p>}
        {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
      </div>

      {sheet && (
        <div className={card}>
          <p className="text-lg font-bold text-stone-900">{sheet.title || "Storyboard"}</p>
          <p className="mb-3 text-xs text-stone-500">{sheet.scenes.length} scenes · {sheet.scenes.reduce((a, s) => a + planScene(s).duration, 0)} seconds. Edit anything before you create the production.</p>
          {problems.length > 0 && <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Check these (the AI did not fully fix them): {problems.join(" ")}</div>}
          <div className="space-y-3">
            {sheet.scenes.map((s, i) => {
              const talking = s.kind !== "photo";
              const used = s.line ? spokenUnits(s.line, lang) : 0;
              const limit = maxUnits(planScene(s).duration, lang);
              return (
                <div key={i} className="rounded-lg border border-stone-200 p-3">
                  <div className="flex items-start gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photoOf(usedPhotos[(s.photo ?? 1) - 1]?.id ?? 0)?.image_url ?? ""} alt="" className="h-20 w-16 flex-none rounded object-cover" />
                    <div className="min-w-0 flex-1 text-sm">
                      <p className="font-bold text-stone-900">{i + 1}. {s.kind === "photo" ? "Property" : s.kind === "end" ? "Closing" : "You present"} <span className="font-normal text-stone-500">· {planScene(s).duration}s · photo {s.photo}</span></p>
                      {s.purpose && <p className="text-xs text-stone-500">{s.purpose}</p>}
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-start gap-3">
                    <MovePreview src={photoOf(usedPhotos[(s.photo ?? 1) - 1]?.id ?? 0)?.image_url ?? ""} move={s.move ?? "still"} seconds={planScene(s).duration} />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold uppercase tracking-wider text-stone-500">Camera</p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {MOVE_IDS.map((m) => <button key={m} type="button" className={chip((s.move ?? "still") === m)} onClick={() => editScene(i, { move: m })}>{MOVES[m].label}</button>)}
                      </div>
                      <p className="mt-2 text-xs font-bold uppercase tracking-wider text-stone-500">Made by</p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        <button type="button" className={chip((s.mode ?? "simple") === "simple")} onClick={() => editScene(i, { mode: "simple" })}>Simple move (free)</button>
                        <button type="button" className={chip(s.mode === "ai")} onClick={() => editScene(i, { mode: "ai" })}>AI live (credits)</button>
                      </div>
                      <p className="mt-1 text-xs text-stone-500">{s.mode === "ai" ? `Runway animates the picture${talking ? " with you in it" : ""}. It follows the camera move as a request, not exactly. About ${planScene(s).credits} credits.` : `The picture itself moves exactly as in the preview. Free.${talking ? (myVoice ? " Your voice plays over it." : " Needs My voice (below), because it has no sound of its own.") : ""}`}</p>
                    </div>
                  </div>
                  {talking && (
                    <>
                      <textarea className={`${field} mt-2 py-2`} rows={2} value={s.line} onChange={(e) => editScene(i, { line: e.target.value })} />
                      <p className={`text-xs ${used > limit ? "text-red-700" : "text-stone-500"}`}>{used}/{limit} {lang === "zh" ? "characters" : "words"} for {planScene(s).duration}s{used > limit ? " — too long to say clearly" : ""}</p>
                      <div className="mt-1 flex flex-wrap gap-2">
                        <input className={`${field} !min-h-9 flex-1`} value={s.cue} onChange={(e) => editScene(i, { cue: e.target.value })} placeholder="What you do" />
                        <select className={`${field} !min-h-9 w-32`} value={s.avatar} onChange={(e) => editScene(i, { avatar: e.target.value as Scene["avatar"] })}>
                          <option value="left">Left</option><option value="center">Centre</option><option value="right">Right</option>
                        </select>
                      </div>
                    </>
                  )}
                  <input className={`${field} !min-h-9 mt-2`} value={s.onScreen} onChange={(e) => editScene(i, { onScreen: e.target.value })} placeholder="Words on screen (short)" />
                </div>
              );
            })}
          </div>
          <div className="mt-4 rounded-lg border border-stone-200 p-3">
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-stone-500">Voice</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={chip(myVoice)} onClick={() => setMyVoice(true)}>My voice (voiceover)</button>
              <button type="button" className={chip(!myVoice)} onClick={() => setMyVoice(false)}>AI voice from the video</button>
            </div>
            <p className="mt-2 text-xs text-stone-500">{myVoice ? "Your cloned voice reads each line over the video. You gesture on screen but do not speak, so there is no mouth mismatch. Needs your voice set up above." : "The presenter's voice comes with the video clip and is not yours."}</p>
          </div>
          <button type="button" className={`${primary} mt-4`} disabled={busy !== ""} onClick={() => void createProduction()}>{busy === "create" ? "Creating…" : "Create the production"}</button>
        </div>
      )}

      {jobs.map((job, ji) => {
        const done = job.scenes.filter((s) => s.status === "completed" || s.status === "merged").length;
        const all = job.scenes.length;
        const open = job.status !== "completed";
        return (
          <div key={job.id} className={card}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-stone-500">{ji === 0 ? "5 · Production" : "Earlier video"}</p>
                <p className="text-base font-bold text-stone-900">{job.storyboard?.title || "Video A"} <span className="text-xs font-normal text-stone-500">{new Date(job.created_at).toLocaleString("en-MY")}</span></p>
              </div>
              <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-semibold text-stone-700">{job.status === "completed" ? "Finished" : `${done}/${all} scenes saved`}</span>
            </div>

            {open && (
              <div className="mt-3 space-y-2">
                {job.scenes.map((s) => {
                  const talking = s.spec.kind !== "photo";
                  return (
                    <div key={s.id} className="rounded-lg border border-stone-200 p-3 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-stone-900">Scene {s.n}</span>
                        <span className="text-xs text-stone-500">{talking ? `you present · ${s.spec.line ? `“${s.spec.line}”` : ""}` : "property"}</span>
                        {needsVoice(s) && <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${s.has_voice ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"}`}>{s.has_voice ? "your voice ready" : "voice not made"}</span>}
                        <span className={`ml-auto rounded-full px-2.5 py-1 text-xs font-semibold ${s.status === "failed" ? "bg-red-100 text-red-800" : s.status === "completed" ? "bg-green-100 text-green-800" : "bg-stone-100 text-stone-700"}`}>
                          {working[s.id] ? "Working" : s.stage === "frame_done" && s.status === "processing" ? "Check your picture" : STATUS_TEXT[s.status] ?? s.status}
                        </span>
                      </div>
                      {working[s.id] && <p className="mt-1 text-xs text-stone-600">{s.spec.kind !== "photo" && !s.frame_url ? "Making the picture of you at the property… this takes up to a minute. Keep this page open." : "Working on it… keep this page open."}</p>}
                      {(sceneError[s.id] || s.error_message) && <p className="mt-1 text-xs text-red-700">{sceneError[s.id] || s.error_message}</p>}
                      {s.frame_url && s.status !== "completed" && (
                        <div className="mt-2">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={s.frame_url} alt="You at the property" className="max-h-72 rounded-lg" />
                          {s.stage === "frame_done" && <p className="mt-1 text-xs text-stone-500">Does it look like you, standing there for real, with the property unchanged? If not, try another before spending video credits.</p>}
                        </div>
                      )}
                      {s.clip_url && s.status === "completed" && <video src={s.clip_url} controls playsInline className="mt-2 max-h-72 rounded-lg bg-black" />}
                      <div className="mt-2 flex flex-wrap gap-2">
                        {s.stage === "frame_done" && s.status === "processing" && (
                          <>
                            <button type="button" className={primary} disabled={busy !== "" || !!working[s.id]} onClick={() => void drive(s.id, { approveFrame: true })}>{working[s.id] ? "Working…" : "Looks like me: make the video"}</button>
                            <button type="button" className={btn} disabled={busy !== "" || !!working[s.id]} onClick={() => void drive(s.id, { newFrame: true })}>Try another picture</button>
                          </>
                        )}
                        {s.status === "failed" && <button type="button" className={btn} disabled={busy !== "" || !!working[s.id]} onClick={() => void drive(s.id, { retry: true, approveFrame: s.stage === "frame_done" })}>{working[s.id] ? "Working…" : "Retry this scene"}</button>}
                        {s.status === "pending" && <button type="button" className={btn} disabled={busy !== "" || !!working[s.id]} onClick={() => void drive(s.id)}>{working[s.id] ? "Working…" : "Make this scene"}</button>}
                      </div>
                    </div>
                  );
                })}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button type="button" className={btn} disabled={busy !== "" || done === all} onClick={() => void runAll(job)}>{busy === "run" ? "Working… keep this page open" : "Make all scenes"}</button>
                  {job.scenes.some(needsVoice) && <button type="button" className={btn} disabled={busy !== "" || job.scenes.every((x) => !needsVoice(x) || x.has_voice)} onClick={() => void makeVoices(job)}>{busy === "voice" ? "Making your voice…" : job.scenes.every((x) => !needsVoice(x) || x.has_voice) ? "Your voice is ready" : "Make my voice for the scenes"}</button>}
                  <button type="button" className={primary} disabled={busy !== "" || done !== all || job.scenes.some((x) => needsVoice(x) && !x.has_voice)} onClick={() => void merge(job)}>{busy === "merge" ? "Joining…" : job.status === "merging" ? "Try joining again" : "Merge all scenes in order"}</button>
                </div>
                {job.status === "merging" && <p className="text-sm text-amber-800">Joining started but has not finished. If it has been more than a few minutes, press Try joining again. Your scenes are safe.</p>}
                <p className="text-xs text-stone-500">Each scene is saved on its own first. After you merge, the separate scene clips are deleted and only the finished video is kept. Presenter scenes wait for you to approve the picture of you before spending video credits.</p>
                {job.error_message && <p className="text-sm text-red-700">{job.error_message}</p>}
              </div>
            )}

            {job.status === "completed" && job.final_video_url && (
              <div className="mt-3">
                <video src={job.final_video_url} controls playsInline className="max-h-[480px] rounded-lg bg-black" />
                <a className={`${btn} mt-2 inline-flex items-center`} href={job.final_video_url} download target="_blank" rel="noreferrer">Download MP4</a>
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
