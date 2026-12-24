"use client";

import { useMemo, useState } from "react";
import { buildCaption, MAX_SEND_PHOTOS, orderedPhotoUrls, sendPhotoName, withLink, type ShareListing, type SharePhoto } from "@/lib/shareKit";
import type { Lang } from "@/site/i18n";

/*
| SEND PHOTOS. One tap puts all the listing's photos and a plain caption into the phone's share menu,
| so you pick a colleague's WhatsApp and they receive real pictures they can save.
| Only photos already on the listing and facts already public on the website are sent (no street address).
| Nothing is sent by MIB: you choose who gets it in your own share menu.
*/

const LANGS: { id: Lang; label: string }[] = [{ id: "en", label: "English" }, { id: "ms", label: "BM" }, { id: "zh", label: "中文" }];

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export default function SendPhotos({ listing, photos }: { listing: ShareListing; photos: SharePhoto[] | null | undefined }) {
  const [lang, setLang] = useState<Lang>("en");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const all = useMemo(() => orderedPhotoUrls(listing.category, photos), [listing.category, photos]);
  const urls = all.slice(0, MAX_SEND_PHOTOS);
  const caption = useMemo(() => withLink(buildCaption(listing, lang), listing.id, lang, "share"), [listing, lang]);

  async function load(): Promise<File[]> {
    const files = await Promise.all(
      urls.map(async (u, i) => {
        const res = await fetch(u, { mode: "cors" });
        if (!res.ok) throw new Error("A photo could not be loaded.");
        const blob = await res.blob();
        return new File([blob], sendPhotoName(listing.title, i), { type: blob.type || "image/jpeg" });
      }),
    );
    return files;
  }

  async function send() {
    setBusy(true);
    setNotice("Getting the photos ready…");
    await copyText(caption); // many apps ignore shared text, so it is also on the clipboard
    try {
      const files = await load();
      if (typeof navigator.share === "function" && typeof navigator.canShare === "function" && navigator.canShare({ files })) {
        await navigator.share({ files, text: caption });
        setNotice("Caption copied too. Paste it if the app left it out.");
      } else {
        setNotice("This browser cannot send photos from here. Use Save photos, then send them from your gallery. The caption is copied.");
      }
    } catch (e) {
      setNotice((e as Error).name === "AbortError" ? "" : "Sending failed. Try Save photos instead. The caption is copied.");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setBusy(true);
    setNotice("Saving the photos…");
    await copyText(caption);
    try {
      const files = await load();
      for (const f of files) {
        const href = URL.createObjectURL(f);
        const a = document.createElement("a");
        a.href = href;
        a.download = f.name;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(() => URL.revokeObjectURL(href), 10_000);
        await new Promise((r) => window.setTimeout(r, 250));
      }
      setNotice(`${files.length} photos saved. Caption copied.`);
    } catch {
      setNotice("Could not save the photos.");
    } finally {
      setBusy(false);
    }
  }

  const box = "bg-white border rounded-xl shadow-sm p-4 sm:p-5";
  const cap = "mb-2 text-xs font-bold uppercase tracking-wide text-[var(--copper)]";
  const seg = (on: boolean) => `min-h-12 rounded-lg border text-sm font-bold ${on ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 bg-white text-stone-800"}`;

  if (urls.length === 0) {
    return <div className={`${box} mb-4 text-sm text-stone-600`}>Add photos to this listing, then you can send them to a colleague from here.</div>;
  }

  return (
    <div className={`${box} mb-4`} data-testid="send-photos">
      <p className={cap}>Send photos to a colleague</p>
      <div className="mb-3 flex gap-1.5 overflow-x-auto">
        {urls.slice(0, 6).map((u, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={u} src={u} alt="" loading="lazy" className="h-16 w-16 shrink-0 rounded-lg object-cover" data-i={i} />
        ))}
        {urls.length > 6 && <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-sm font-bold text-stone-600">+{urls.length - 6}</div>}
      </div>
      <p className="mb-2 text-sm text-stone-700">{urls.length} photo{urls.length === 1 ? "" : "s"}{all.length > urls.length ? ` (the first ${urls.length} of ${all.length})` : ""} and a caption.</p>
      <p className={cap}>Caption language</p>
      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Caption language">
        {LANGS.map((l) => (
          <button key={l.id} type="button" onClick={() => setLang(l.id)} aria-pressed={lang === l.id} className={seg(lang === l.id)}>{l.label}</button>
        ))}
      </div>
      <div className="mt-3 space-y-2">
        <button type="button" onClick={send} disabled={busy} className="min-h-14 w-full rounded-xl bg-[var(--copper)] px-4 text-base font-bold text-white disabled:opacity-60">
          {busy ? "Preparing…" : "Send photos…"}
        </button>
        <button type="button" onClick={save} disabled={busy} className="min-h-12 w-full rounded-xl border border-stone-300 bg-white text-sm font-bold disabled:opacity-60">Save photos to phone</button>
      </div>
      <p className="mt-2 text-xs text-stone-600">Your phone&apos;s share menu opens with the photos attached. Pick your colleague&apos;s WhatsApp and send. Nothing is sent until you do.</p>
      {notice && <p role="status" className="mt-2 text-sm font-semibold text-stone-800">{notice}</p>}
    </div>
  );
}
