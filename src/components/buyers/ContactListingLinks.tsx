"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { filterOptions, type LinkedListing, type LinkRole, type ListingOption } from "@/lib/contactLinks";

/*
| LINKED LISTINGS (contact page). The contact is linked to listings by hand, as a Buyer or the Owner.
| Pick a listing (cover photo + title), choose the role, press Link. The list below shows every link,
| with "Change" (Buyer <-> Owner) and "Remove" (only the link: never the listing or the contact).
*/

type Props = {
  contactId: number;
  listings: ListingOption[];
  links: LinkedListing[];
  /** false until supabase/audit/13_listing_buyers.sql has been run (Owner links work without it). */
  buyerTableReady: boolean;
};

const rm = (n: number | null) => (n === null ? "" : `RM ${n.toLocaleString("en-MY")}`);
const sub = (l: ListingOption) => [l.area, rm(l.price), l.status].filter(Boolean).join(" · ");
const roleName = (r: LinkRole) => (r === "buyer" ? "Buyer" : "Owner");
const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-MY", { day: "numeric", month: "short", year: "numeric" }) : "");

function Thumb({ src, big = false }: { src: string | null; big?: boolean }) {
  const size = big ? "h-[62px] w-[84px]" : "h-12 w-16";
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt="" className={`${size} shrink-0 rounded-md bg-gray-200 object-cover`} /> : <div className={`${size} shrink-0 rounded-md bg-gray-200`} aria-hidden />;
}

export default function ContactListingLinks({ contactId, listings, links, buyerTableReady }: Props) {
  const router = useRouter();
  const [picked, setPicked] = useState<ListingOption | null>(null);
  const [role, setRole] = useState<LinkRole>("buyer");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hi, setHi] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const byId = useMemo(() => new Map(listings.map((l) => [l.id, l])), [listings]);
  const linkOf = useMemo(() => new Map(links.map((l) => [l.propertyId, l])), [links]);
  const shown = useMemo(() => filterOptions(listings, query), [listings, query]);

  useEffect(() => {
    const away = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, []);

  useEffect(() => {
    if (open) searchRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), message.kind === "ok" ? 3000 : 9000);
    return () => clearTimeout(t);
  }, [message]);

  // Someone else owns the chosen listing: the Owner button cannot work, so say so before the click
  const ownerClash = picked !== null && role === "owner" && picked.ownerId !== null && picked.ownerId !== contactId;
  const noTable = role === "buyer" && !buyerTableReady;

  function choose(l: ListingOption) {
    if (linkOf.has(l.id)) return;
    setPicked(l);
    setOpen(false);
    setQuery("");
  }

  function onSearchKey(e: React.KeyboardEvent) {
    if (e.key === "Escape") setOpen(false);
    else if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(shown.length - 1, h + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); if (shown[hi]) choose(shown[hi]); }
  }

  async function call(method: "POST" | "PATCH" | "DELETE", propertyId: number, r?: LinkRole) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/contacts/${contactId}/listings${method === "DELETE" ? `?propertyId=${propertyId}` : ""}`, {
        method,
        headers: method === "DELETE" ? undefined : { "Content-Type": "application/json" },
        body: method === "DELETE" ? undefined : JSON.stringify({ propertyId, role: r }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ kind: "error", text: data.error || "That did not work. Please try again." });
        return false;
      }
      router.refresh();
      return true;
    } catch {
      setMessage({ kind: "error", text: "No connection. Please try again." });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function link() {
    if (!picked || ownerClash || noTable) return;
    const name = picked.title;
    if (await call("POST", picked.id, role)) {
      setMessage({ kind: "ok", text: `Linked as ${roleName(role)}: ${name}` });
      setPicked(null);
    }
  }

  async function change(l: LinkedListing) {
    const next: LinkRole = l.role === "buyer" ? "owner" : "buyer";
    if (await call("PATCH", l.propertyId, next)) setMessage({ kind: "ok", text: `Changed to ${roleName(next)}` });
  }

  async function remove(l: LinkedListing) {
    const title = byId.get(l.propertyId)?.title ?? `Listing #${l.propertyId}`;
    if (!window.confirm(`Remove this link?\n\n${title}\n\nThe listing and the contact stay as they are.`)) return;
    if (await call("DELETE", l.propertyId)) setMessage({ kind: "ok", text: "Link removed" });
  }

  return (
    <div id="link-listing" className="scroll-mt-4 border-t p-6 sm:p-8">
      <h2 className="mb-4 text-2xl font-bold">Link a listing</h2>

      {!buyerTableReady && (
        <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Buyer links need one setup step: run <b>supabase/audit/13_listing_buyers.sql</b> in Supabase once. Owner links already work.
        </p>
      )}

      <div className="grid gap-3 md:grid-cols-[1fr_auto_auto] md:items-start">
        {/* LISTING DROPDOWN */}
        <div ref={boxRef} className="relative">
          <span className="mb-1 block text-xs text-gray-500">Listing</span>
          <button
            type="button"
            aria-haspopup="listbox"
            aria-expanded={open}
            onClick={() => { setOpen((o) => !o); setHi(0); }}
            className={`flex min-h-[58px] w-full items-center gap-3 rounded-[10px] border-[1.5px] bg-white px-3 py-2 text-left ${open ? "border-blue-600 ring-4 ring-blue-600/15" : "border-gray-400"}`}
          >
            {picked ? (
              <>
                <Thumb src={picked.thumb} />
                <span className="min-w-0">
                  <span className="block font-bold leading-tight">{picked.title}</span>
                  <span className="block text-[12.5px] text-gray-500">{sub(picked)}</span>
                </span>
              </>
            ) : (
              <span className="text-gray-500">Choose a listing…</span>
            )}
            <span className="ml-auto text-gray-500" aria-hidden>▾</span>
          </button>

          {open && (
            <div className="absolute left-0 right-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl border-[1.5px] border-blue-600 bg-white shadow-2xl">
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => { setQuery(e.target.value); setHi(0); }}
                onKeyDown={onSearchKey}
                placeholder="Search by title, area or number…"
                autoComplete="off"
                className="w-full border-b px-3.5 py-3 text-base outline-none"
              />
              <div role="listbox" className="max-h-[330px] overflow-auto">
                {shown.length === 0 && <p className="p-4 text-sm text-gray-500">No listing matches.</p>}
                {shown.map((l, i) => {
                  const k = linkOf.get(l.id);
                  return (
                    <div
                      key={l.id}
                      role="option"
                      aria-selected={picked?.id === l.id}
                      aria-disabled={!!k}
                      onMouseEnter={() => setHi(i)}
                      onClick={() => choose(l)}
                      className={`flex items-center gap-3 border-b px-3.5 py-2.5 ${k ? "cursor-not-allowed opacity-55" : "cursor-pointer"} ${i === hi && !k ? "bg-blue-50" : ""}`}
                    >
                      <Thumb src={l.thumb} />
                      <div className="min-w-0">
                        <p className="font-bold leading-tight">{l.title}</p>
                        <p className="text-[12.5px] text-gray-500">{sub(l)}</p>
                        {l.ownerId !== null && l.ownerId !== contactId && <p className="text-[12px] text-gray-500">Owner: {l.ownerName ?? "another contact"}</p>}
                        {k && <span className={`mt-1 inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${k.role === "buyer" ? "bg-blue-100 text-blue-700" : "bg-amber-100 text-amber-800"}`}>Already linked as {roleName(k.role)}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* ROLE */}
        <div>
          <span className="mb-1 block text-xs text-gray-500">This contact is the</span>
          <div className="flex h-[58px] overflow-hidden rounded-[10px] border-[1.5px] border-gray-400" role="group" aria-label="Role">
            {(["buyer", "owner"] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRole(r)}
                aria-pressed={role === r}
                className={`flex-1 px-5 font-bold md:flex-none ${role === r ? (r === "buyer" ? "bg-blue-600 text-white" : "bg-amber-700 text-white") : "bg-white text-gray-500"}`}
              >
                {roleName(r)}
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="mb-1 block text-xs text-transparent" aria-hidden>.</span>
          <button
            type="button"
            onClick={link}
            disabled={!picked || busy || ownerClash || noTable}
            className="h-[58px] w-full rounded-lg bg-blue-600 px-6 font-bold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-45 md:w-auto"
          >
            {busy ? "Saving…" : "Link"}
          </button>
        </div>
      </div>

      {ownerClash && picked && (
        <p className="mt-2 text-sm text-red-700">
          {picked.ownerName ?? "Another contact"} is already the Owner of this listing. A listing has one owner: remove that link first, or link this contact as a Buyer.
        </p>
      )}
      <p className="mt-2 text-[12.5px] text-gray-500">One contact can be linked to many listings, and can be the Buyer on one and the Owner on another.</p>

      {message && (
        <p role="status" className={`mt-3 rounded-lg px-3 py-2 text-sm font-semibold ${message.kind === "ok" ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800"}`}>{message.text}</p>
      )}

      {/* LINKED LIST */}
      <div className="mt-6 border-t">
        {links.length === 0 && <p className="py-4 text-gray-500">No listings linked yet.</p>}
        {links.map((l) => {
          const o = byId.get(l.propertyId);
          return (
            <div key={`${l.role}-${l.propertyId}`} className="flex flex-wrap items-center gap-3.5 border-b py-3">
              <Thumb src={o?.thumb ?? null} big />
              <div className="min-w-0 flex-1 basis-56">
                <Link href={`/listings/${l.propertyId}`} className="font-bold leading-tight hover:underline">{o?.title ?? `Listing #${l.propertyId}`}</Link>
                {o && <p className="text-[12.5px] text-gray-500">{sub(o)}</p>}
                {l.linkedAt && <p className="text-[12.5px] text-gray-500">Linked {date(l.linkedAt)}</p>}
              </div>
              <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${l.role === "buyer" ? "bg-blue-100 text-blue-700" : "bg-amber-100 text-amber-800"}`}>{roleName(l.role)}</span>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={() => change(l)} className="rounded-lg border border-gray-300 px-2.5 py-1.5 text-[13px] hover:bg-gray-50 disabled:opacity-50">
                  Change to {l.role === "buyer" ? "Owner" : "Buyer"}
                </button>
                <button type="button" disabled={busy} onClick={() => remove(l)} className="rounded-lg border border-red-200 px-2.5 py-1.5 text-[13px] text-red-700 hover:bg-red-50 disabled:opacity-50">
                  Remove
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
