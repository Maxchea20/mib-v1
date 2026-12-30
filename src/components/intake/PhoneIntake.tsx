"use client";

import { useState } from "react";
import Link from "next/link";

/*
| List from my phone: paste the description, pick the photos, press the button. A private draft is made
| (Inactive, not public) for you to check. Photos are shrunk on the phone first, then sent one by one.
*/

const MAX_PHOTOS = 30;

async function shrink(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    // a photo that already fits (WhatsApp, Facebook) is sent as it is: saving it again would only make it worse
    if (file.type === "image/jpeg" && Math.max(bmp.width, bmp.height) <= 1600 && file.size < 3_000_000) return file;
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.9));
    return blob ?? file;
  } catch {
    return file; // the server can still handle it if it is small enough
  }
}

export default function PhoneIntake() {
  const [text, setText] = useState("");
  const [agent, setAgent] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ id: number; title: string; saved: number; failed: number; notes: string[] } | null>(null);

  async function go() {
    setError("");
    setDone(null);
    setBusy(true);
    try {
      setProgress("Reading the description…");
      const res = await fetch("/api/intake/phone/draft", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, agent }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "The draft could not be made.");
      let saved = 0;
      let failed = 0;
      for (let i = 0; i < files.length; i++) {
        setProgress(`Uploading photo ${i + 1} of ${files.length}…`);
        try {
          const blob = await shrink(files[i]);
          const form = new FormData();
          form.set("propertyId", String(data.propertyId));
          form.set("index", String(i));
          form.set("file", blob, `photo-${i + 1}.jpg`);
          const r = await fetch("/api/intake/phone/photo", { method: "POST", body: form });
          if (!r.ok) throw new Error();
          saved++;
        } catch {
          failed++;
        }
      }
      setDone({ id: data.propertyId, title: data.title, saved, failed, notes: data.notes ?? [] });
      setText("");
      setFiles([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "It did not work.");
    } finally {
      setBusy(false);
      setProgress("");
    }
  }

  const ready = text.trim().length >= 20 && !busy;

  return (
    <div className="mt-6 space-y-4">
      <div>
        <label htmlFor="pi-text" className="block text-sm font-semibold">Description</label>
        <textarea id="pi-text" value={text} onChange={(e) => setText(e.target.value)} disabled={busy} rows={10} placeholder="Paste the agent's description here" className="mt-1 w-full rounded-lg border border-gray-300 bg-white p-3 text-base text-black" />
        <p className="mt-1 text-xs text-gray-500">Phone numbers, emails and links are removed before the AI reads it.</p>
      </div>

      <div>
        <label htmlFor="pi-agent" className="block text-sm font-semibold">Co-broke agent name (optional)</label>
        <input id="pi-agent" value={agent} onChange={(e) => setAgent(e.target.value)} disabled={busy} className="mt-1 min-h-12 w-full rounded-lg border border-gray-300 bg-white px-3 text-base text-black" />
      </div>

      <div>
        <label htmlFor="pi-photos" className="block text-sm font-semibold">Photos (the first one becomes the cover)</label>
        <input id="pi-photos" type="file" accept="image/*" multiple disabled={busy} onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, MAX_PHOTOS))} className="mt-1 block w-full text-base" />
        <p className="mt-1 text-xs text-gray-500">{files.length ? `${files.length} photo${files.length === 1 ? "" : "s"} chosen (up to ${MAX_PHOTOS}).` : `Choose up to ${MAX_PHOTOS} photos from your gallery.`}</p>
      </div>

      <button type="button" onClick={go} disabled={!ready} className="min-h-12 w-full rounded-lg bg-black px-5 text-base font-semibold text-white disabled:opacity-40">
        {busy ? progress || "Working…" : "Make draft listing"}
      </button>

      {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
      {done && (
        <div role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-900">
          <p className="font-semibold">Draft made: {done.title}</p>
          <p className="mt-1">{done.saved} photo{done.saved === 1 ? "" : "s"} saved{done.failed ? `, ${done.failed} failed (add them in the Media Manager)` : ""}. It is private (Inactive). Please check every detail before going live.</p>
          {done.notes.length > 0 && <ul className="mt-2 list-disc pl-5">{done.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
          <Link href={`/listings/${done.id}`} className="mt-3 inline-flex min-h-12 items-center rounded-lg bg-black px-4 font-semibold text-white">Open the listing</Link>
        </div>
      )}
    </div>
  );
}
