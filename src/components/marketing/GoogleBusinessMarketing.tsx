"use client";

import { useEffect, useState } from "react";
import ThumbImg from "@/components/ThumbImg";
import { pickPhoto } from "@/lib/googlePhoto";
import { loadGooglePosted, type GooglePosted } from "@/lib/googlePosted";
import { supabase } from "@/lib/supabase";

type Listing = {
  id: number;
  title?: string | null;
  headline?: string | null;
  price?: number | string | null;
  area?: string | null;
  [key: string]: any;
};

const DAY = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", timeZone: "Asia/Kuala_Lumpur" });
const WHATSAPP_KEY = "mib_whatsapp_number";

export default function GoogleBusinessMarketing({
  listings,
}: {
  listings: Listing[];
}) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [whatsapp, setWhatsapp] = useState("");
  const [dryRun, setDryRun] = useState(false);
  const [search, setSearch] = useState("");
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [preview, setPreview] = useState<any>(null);

  useEffect(() => {
    try {
      setWhatsapp(localStorage.getItem(WHATSAPP_KEY) ?? "");
    } catch {}
  }, []);

  // Listings already on Google, or waiting to go up: greyed out. The server checks again.
  const [posted, setPosted] = useState<Map<number, GooglePosted>>(new Map());
  const [postedError, setPostedError] = useState(false);
  const [sentCount, setSentCount] = useState(0);
  useEffect(() => {
    let alive = true;
    loadGooglePosted(supabase).then(({ posted: found, error: loadError }) => {
      if (!alive) return;
      setPostedError(Boolean(loadError));
      if (!loadError) setPosted(found);
    });
    return () => {
      alive = false;
    };
  }, [sentCount]);

  const keyword = search.trim().toLowerCase();
  const filtered = listings.filter(
    (l) =>
      !keyword ||
      `${l.title ?? ""} ${l.area ?? ""}`.toLowerCase().includes(keyword)
  );

  async function post() {
    if (!selectedId) {
      setError("Please select a listing.");
      return;
    }

    setPosting(true);
    setError("");
    setSuccess("");
    setPreview(null);

    try {
      try {
        localStorage.setItem(WHATSAPP_KEY, whatsapp);
      } catch {}

      const response = await fetch("/api/marketing/google-business/post", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          listingId: selectedId,
          whatsappNumber: whatsapp,
          dryRun,
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Failed to queue Google Business post.");
      }

      setPreview(data.preview);
      if (!dryRun) setSelectedId(null);
      setSentCount((n) => n + 1);
      setSuccess(
        dryRun
          ? `✅ Queued as a test (fills the post but does not publish). Job ID: ${data.jobId}`
          : `✅ Google Business post queued. Job ID: ${data.jobId}`
      );
    } catch (err: any) {
      setError(err?.message || "Failed to queue Google Business post.");
    } finally {
      setPosting(false);
    }
  }

  return (
    <div className="max-w-4xl">
      <div className="bg-white border rounded-xl shadow-sm p-6 space-y-5">
        <div>
          <h2 className="text-lg font-semibold text-black mb-1">
            Google Business Profile
          </h2>
          <p className="text-sm text-gray-500">
            Adds the listing to your profile as a Product: photo, name, price,
            description and a WhatsApp link.
          </p>
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium">
            Your WhatsApp number
          </label>
          <input
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
            placeholder="60123456789 (with country code)"
            className="w-full rounded-lg border px-3 py-2"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium">Listing</label>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search listings..."
            className="mb-2 w-full rounded-lg border px-3 py-2"
          />
          {posted.size > 0 && (
            <p className="mb-2 text-xs text-gray-500" data-testid="google-posted">
              Grey = already on Google or waiting ({listings.filter((l) => posted.has(l.id)).length}).
            </p>
          )}
          {postedError && <p className="mb-2 text-xs text-red-600">Could not check which listings are already on Google.</p>}
          <div role="radiogroup" aria-label="Listing" className="max-h-[420px] overflow-y-auto overscroll-contain rounded-lg border" data-testid="google-listings">
            {filtered.length === 0 && <p className="p-6 text-center text-sm text-gray-500">No listings found.</p>}
            {filtered.map((l) => {
              const photo = pickPhoto(l.property_photos);
              const picked = l.id === selectedId;
              const price = Number(l.price);
              const on = posted.get(l.id);
              return (
                <button
                  key={l.id}
                  type="button"
                  role="radio"
                  aria-checked={picked}
                  onClick={() => setSelectedId(l.id)}
                  disabled={posting || Boolean(on)}
                  className={`flex w-full items-center gap-3 border-b p-3 text-left last:border-b-0 ${picked ? "bg-blue-50 ring-2 ring-inset ring-blue-600" : on ? "cursor-not-allowed bg-gray-100" : "hover:bg-gray-50"}`}
                >
                  <span className={`flex h-20 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gray-100 text-xs text-gray-400 ${on ? "opacity-50 grayscale" : ""}`}>
                    {photo ? <ThumbImg src={photo} alt="" loading="lazy" className="h-full w-full object-cover" /> : "No photo"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`line-clamp-2 text-sm font-semibold ${on ? "text-gray-500" : "text-black"}`}>{l.title || l.headline || `Listing #${l.id}`}</span>
                    {price > 0 && <span className={`mt-0.5 block text-sm font-semibold ${on ? "text-gray-500" : "text-green-700"}`}>RM {price.toLocaleString("en-MY")}</span>}
                    {l.area && <span className="block truncate text-xs text-gray-500">{l.area}</span>}
                    {on && (
                      <span className="mt-1 inline-block rounded bg-gray-200 px-2 py-0.5 text-xs font-medium text-gray-700">
                        {on.state === "waiting" ? "Waiting to go to Google" : `Already on Google${on.at ? `, ${DAY.format(new Date(on.at))}` : ""}`}
                      </span>
                    )}
                  </span>
                  {picked && <span aria-hidden="true" className="shrink-0 text-lg font-bold text-blue-600">✓</span>}
                </button>
              );
            })}
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={dryRun}
            onChange={(e) => setDryRun(e.target.checked)}
          />
          Test run — fill the product but don&apos;t publish
        </label>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <p className="text-sm text-red-600">❌ {error}</p>
          </div>
        )}

        {success && (
          <div className="bg-green-50 border border-green-200 rounded-lg p-4 space-y-2">
            <p className="text-sm text-green-700">{success}</p>
            {preview && (
              <pre className="whitespace-pre-wrap text-xs text-gray-700">
                {preview.description ?? preview.summary}
                {"\n\n"}Link: {preview.button_url}
              </pre>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={post}
          disabled={posting || !selectedId}
          className="bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 text-white px-5 py-3 rounded-lg font-semibold"
        >
          {posting
            ? "Queuing..."
            : dryRun
              ? "Test Google Business Post"
              : "Post to Google Business"}
        </button>
      </div>
    </div>
  );
}
