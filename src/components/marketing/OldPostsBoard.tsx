"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ageDays, firstBatch, MAX_DELETE_AT_ONCE, OLD_AFTER_DAYS, type PostRow, type Summary } from "@/lib/oldPosts";

/*
| The list of Facebook group posts that are 14+ days old. You tick the ones to remove (or Select
| all, which takes the oldest 100: one press of Delete sends at most that many), press Delete, confirm, and one delete job per post goes to Woody. Nothing is deleted from here directly.
*/

export type ListingTitle = { id: number; title: string | null };
type GroupRow = { group_url: string | null; name: string | null };

const DATE = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur" });
const shortUrl = (u: string) => u.replace(/^https?:\/\/(www\.)?facebook\.com\/groups\//i, "").replace(/\/+$/, "");

export default function OldPostsBoard({
  due, summary, titles, groups, serverNow, missingTable, loadError,
}: {
  due: PostRow[];
  summary: Summary;
  titles: ListingTitle[];
  groups: GroupRow[];
  serverNow: number;
  missingTable: boolean;
  loadError: boolean;
}) {
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<Set<number>>(new Set());
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const titleOf = useMemo(() => new Map(titles.map((t) => [t.id, t.title ?? ""])), [titles]);
  const groupName = useMemo(() => new Map(groups.map((g) => [g.group_url ?? "", g.name ?? ""])), [groups]);
  const rows = due.filter((p) => !sent.has(p.id));

  const toggle = (id: number) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (next.size < MAX_DELETE_AT_ONCE) next.add(id);
      return next;
    });

  const batch = firstBatch(rows);
  const allPicked = batch.length > 0 && batch.every((id) => picked.has(id));
  const full = picked.size >= MAX_DELETE_AT_ONCE;

  async function send() {
    const ids = rows.filter((p) => picked.has(p.id)).map((p) => p.id);
    if (ids.length === 0 || busy) return;
    if (!window.confirm(`Delete ${ids.length} Facebook post${ids.length === 1 ? "" : "s"}? The worker opens each one and deletes it only if it has no likes and no comments. This cannot be undone.`)) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/marketing/facebook/remove-posts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        setMessage({ ok: false, text: json.error || "Could not send the delete jobs." });
      } else {
        setSent((prev) => new Set([...prev, ...ids]));
        setPicked(new Set());
        setMessage({ ok: true, text: `${json.jobCount} delete job${json.jobCount === 1 ? "" : "s"} sent. Posts with likes or comments will be kept. Watch them on the Worker queue page.` });
      }
    } catch {
      setMessage({ ok: false, text: "Network problem. Nothing was sent." });
    } finally {
      setBusy(false);
    }
  }

  if (missingTable) {
    return (
      <div className="mt-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900">
        One-time setup needed: run <code>supabase/audit/14_facebook_posts.sql</code> in the Supabase SQL editor. Posts Woody makes after that are recorded here.
      </div>
    );
  }

  return (
    <div className="mt-6">
      {loadError && <div className="mb-4 rounded-xl border border-red-300 bg-red-50 p-3 text-red-900">Could not load the posts. Refresh to try again.</div>}

      <div className="flex flex-wrap gap-2 text-sm">
        <span className="rounded-full bg-red-100 px-3 py-1 text-red-900">{summary.due} ready to delete ({OLD_AFTER_DAYS}+ days)</span>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">{summary.notYetDue} newer</span>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">{summary.removing} being deleted</span>
        <span className="rounded-full bg-emerald-100 px-3 py-1 text-emerald-900">{summary.kept} kept (likes or comments)</span>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">{summary.noLink} without a link (not listed)</span>
      </div>

      {message && (
        <div className={`mt-4 rounded-xl border p-3 ${message.ok ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-red-300 bg-red-50 text-red-900"}`}>
          {message.text} {message.ok && <Link href="/queue" className="underline">Open Worker queue</Link>}
        </div>
      )}

      {rows.length === 0 ? (
        <p className="mt-6 text-slate-600">No posts are {OLD_AFTER_DAYS} days old yet. Only posts made after the tracking was switched on appear here.</p>
      ) : (
        <>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={allPicked} onChange={() => setPicked(allPicked ? new Set() : new Set(batch))} />
              {rows.length > batch.length ? `Select the oldest ${batch.length}` : `Select all (${rows.length})`}
            </label>
            <button
              type="button"
              onClick={send}
              disabled={busy || picked.size === 0}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
            >
              {busy ? "Sending..." : `Delete selected (${picked.size})`}
            </button>
            {rows.length > batch.length && (
              <span className="text-sm text-slate-600">Up to {MAX_DELETE_AT_ONCE} at a time. {rows.length} are ready in total.</span>
            )}
          </div>

          <ul className="mt-3 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {rows.map((p) => {
              const title = p.listing_id !== null ? titleOf.get(p.listing_id) : "";
              const group = groupName.get(p.group_url) || shortUrl(p.group_url);
              return (
                <li key={p.id} className="flex items-start gap-3 p-3">
                  <input type="checkbox" className="mt-1" checked={picked.has(p.id)} disabled={full && !picked.has(p.id)} onChange={() => toggle(p.id)} aria-label="Select post" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{title || (p.listing_id !== null ? `Listing #${p.listing_id}` : "Unknown listing")}</div>
                    <div className="truncate text-sm text-slate-600">{group}</div>
                    <div className="text-xs text-slate-500">
                      Posted {DATE.format(Date.parse(p.posted_at))} · {ageDays(p.posted_at, serverNow)} days ago
                      {p.status === "remove_failed" && <span className="ml-2 text-red-700">Last delete failed{p.error ? `: ${p.error}` : ""}</span>}
                    </div>
                  </div>
                  {p.post_url && (
                    <a href={p.post_url} target="_blank" rel="noreferrer" className="shrink-0 text-sm text-sky-700 underline">View</a>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
