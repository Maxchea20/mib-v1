"use client";

import type React from "react";
import { useEffect, useState } from "react";
import { pdf, type DocumentProps } from "@react-pdf/renderer";
import ClientInfoSheet from "./ClientInfoSheet";
import { DEFAULT_OPTIONS, type SheetOptions } from "@/lib/clientSheet";

/*
| Client info sheet: a pop-up with the choices (my WhatsApp + REN, price, how many photos), remembered for next time,
| then the PDF is made on this device and downloaded.
*/

const KEY = "mib-client-sheet-options";

function loadOptions(): SheetOptions {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null");
    if (o && typeof o === "object") {
      return { contact: o.contact !== false, price: o.price !== false, photos: o.photos === 0 || o.photos === 4 ? o.photos : 7 };
    }
  } catch {
    /* no saved choice */
  }
  return DEFAULT_OPTIONS;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default function ClientInfoSheetButton({ listing }: { listing: any }) {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<SheetOptions>(DEFAULT_OPTIONS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOptions(loadOptions());
  }, [open]);

  const set = (patch: Partial<SheetOptions>) => {
    const next = { ...options, ...patch };
    setOptions(next);
    try {
      window.localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* not saved */
    }
  };

  async function make() {
    setBusy(true);
    setError("");
    try {
      const doc = (<ClientInfoSheet listing={listing} options={options} logoUrl={`${window.location.origin}/brand/logo-header.png`} />) as React.ReactElement<DocumentProps>;
      const blob = await pdf(doc).toBlob();
      const url = window.URL.createObjectURL(blob);
      const a = window.document.createElement("a");
      a.href = url;
      a.download = `${listing.title || "property"}-info-sheet.pdf`;
      window.document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      setOpen(false);
    } catch (e) {
      console.error("Client info sheet failed:", e);
      setError("The sheet could not be made. Check your internet and try again.");
    } finally {
      setBusy(false);
    }
  }

  const choice = (n: 0 | 4 | 7, label: string) => (
    <label key={n} className="flex min-h-12 cursor-pointer items-center gap-3 text-sm text-black">
      <input type="radio" name="sheet-photos" checked={options.photos === n} onChange={() => set({ photos: n })} className="h-5 w-5" />
      {label}
    </label>
  );

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="w-full text-left px-4 py-3 text-sm font-medium text-gray-700 hover:bg-gray-100">
        📄 Client Info Sheet
      </button>

      {open && (
        <div role="dialog" aria-modal="true" aria-label="Client info sheet" className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4">
          <div className="w-full max-w-md rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl">
            <h3 className="text-lg font-bold text-black">Client info sheet</h3>
            <p className="mt-1 text-sm text-gray-600">For sending to a customer. The co-broke agent and their company are never shown.</p>

            <label className="mt-4 flex min-h-12 cursor-pointer items-center gap-3 text-sm font-semibold text-black">
              <input type="checkbox" checked={options.contact} onChange={(e) => set({ contact: e.target.checked })} className="h-5 w-5" />
              Show my WhatsApp and REN
            </label>
            <label className="flex min-h-12 cursor-pointer items-center gap-3 text-sm font-semibold text-black">
              <input type="checkbox" checked={options.price} onChange={(e) => set({ price: e.target.checked })} className="h-5 w-5" />
              Show the price
            </label>

            <fieldset className="mt-2">
              <legend className="text-sm font-semibold text-black">Photos</legend>
              {choice(7, "7 photos (cover + 6)")}
              {choice(4, "4 photos")}
              {choice(0, "No photos")}
            </fieldset>

            {error && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{error}</p>}

            <div className="mt-4 flex gap-2">
              <button type="button" onClick={make} disabled={busy} className="min-h-12 flex-1 rounded-lg bg-black px-4 text-sm font-semibold text-white disabled:opacity-50">
                {busy ? "Making the PDF…" : "Download PDF"}
              </button>
              <button type="button" onClick={() => setOpen(false)} disabled={busy} className="min-h-12 rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-black">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
