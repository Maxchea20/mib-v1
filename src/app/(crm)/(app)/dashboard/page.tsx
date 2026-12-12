export const dynamic = "force-dynamic";

import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import MatchedListings from "@/components/dashboard/MatchedListings";
import Card, { CardHeader } from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import { summarize, type PostRow } from "@/lib/oldPosts";
import { LIVE_STATUSES } from "@/lib/shareKit";
import { formatMoney, getClaimed, getGross } from "@/lib/sales";

const CURRENT_YEAR = new Date().getFullYear();
const SALES_TARGET = 200000;
const DAILY_POST_LIMIT = 250;
const MYT_MS = 8 * 3_600_000;
const clock = () => Date.now();

/** Start of today in Malaysia (UTC+8), as an ISO string. */
function startOfMalaysianDayIso(now: number) {
  const local = now + MYT_MS;
  return new Date(local - (local % 86_400_000) - MYT_MS).toISOString();
}

type Task = { label: string; count: number | null; href: string; hint: string; bad?: boolean };

export default async function DashboardPage() {
  const supabase = await createClient();
  const now = clock();
  const dayStart = startOfMalaysianDayIso(now);

  const jobsToday = (status: string[]) =>
    supabase
      .from("desktop_jobs")
      .select("*", { count: "exact", head: true })
      .eq("job_type", "facebook_group_post")
      .in("status", status)
      .gte("created_at", dayStart);

  const [posted, failed, waiting, postsResult, listingsResult, dealsResult, recentContacts, recentListings] = await Promise.all([
    supabase
      .from("desktop_jobs")
      .select("*", { count: "exact", head: true })
      .eq("job_type", "facebook_group_post")
      .eq("status", "completed")
      .gte("completed_at", dayStart),
    jobsToday(["failed", "error"]),
    supabase
      .from("desktop_jobs")
      .select("*", { count: "exact", head: true })
      .in("status", ["pending", "queued", "scheduled", "waiting", "new", "running", "processing", "claimed", "in_progress", "started"]),
    supabase.from("facebook_posts").select("id,listing_id,group_url,post_url,status,posted_at"),
    supabase.from("properties").select("id,title,status,is_public,translated_at,created_at,price,property_photos(id)"),
    supabase.from("deals").select("*").eq("year", CURRENT_YEAR),
    supabase.from("buyers").select("id,name,status").order("created_at", { ascending: false }).limit(5),
    supabase.from("properties").select("id,title,status,price").order("created_at", { ascending: false }).limit(5),
  ]);

  // ---- Today: what needs doing ----
  const postedToday = posted.count ?? 0;
  const failedToday = failed.count ?? 0;
  const queued = waiting.count ?? 0;
  const limitHit = postedToday >= DAILY_POST_LIMIT;

  const old = postsResult.error ? null : summarize((postsResult.data ?? []) as PostRow[], now);

  const listings = (listingsResult.data ?? []) as {
    id: number;
    title: string | null;
    status: string | null;
    is_public: boolean | null;
    translated_at: string | null;
    created_at: string | null;
    price: number | null;
    property_photos: { id: number }[] | null;
  }[];
  const live = listings.filter((l) => l.is_public === true && LIVE_STATUSES.includes(l.status ?? ""));
  const untranslated = listingsResult.error ? null : live.filter((l) => !l.translated_at).length;
  const drafts = listings.filter((l) => l.status === "Draft");
  const noPhotos = live.filter((l) => !(l.property_photos?.length));

  const tasks: Task[] = [
    { label: "Old Facebook posts to delete", count: old ? old.due : null, href: "/marketing/old-posts", hint: "14+ days old, waiting for your tick" },
    { label: "Failed Facebook jobs today", count: failedToday, href: "/queue", hint: "Check the queue and retry", bad: failedToday > 0 },
    { label: "Listings not yet translated", count: untranslated, href: "/listings/translations", hint: "BM and Chinese pages show English until translated" },
    { label: "Live listings with no photos", count: noPhotos.length, href: "/listings", hint: "Add photos before sharing", bad: noPhotos.length > 0 },
    { label: "Draft listings to finish", count: drafts.length, href: "/listings", hint: "Not on the website yet" },
  ];
  const open = tasks.filter((t) => (t.count ?? 0) > 0);

  // ---- Deals this year ----
  const deals = (dealsResult.data ?? []) as Record<string, unknown>[];
  const gross = deals.reduce((sum, d) => sum + getGross(d), 0);
  const claimed = deals.reduce((sum, d) => sum + getClaimed(d), 0);
  const unclaimed = Math.max(gross - claimed, 0);
  const progress = SALES_TARGET > 0 ? Math.min((gross / SALES_TARGET) * 100, 100) : 0;

  const hour = (new Date(now + MYT_MS).getUTCHours());
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <div className="space-y-6">
      <div>
        <p className="label-caption mb-1">MIB / Dashboard</p>
        <h1 className="text-2xl sm:text-3xl font-display text-[var(--ink)]">{greeting}, Max</h1>
        <p className="text-sm text-[var(--ink-soft)] mt-1">
          {open.length === 0 ? "Nothing needs your attention right now." : `${open.length} thing${open.length === 1 ? "" : "s"} need your attention today.`}
        </p>
      </div>

      {limitHit && (
        <div className="flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          <AlertTriangle size={16} /> Facebook Limit Hit, Try Tomorrow. ({postedToday} / {DAILY_POST_LIMIT} posts done today)
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5">
          <p className="label-caption mb-2">Facebook posts today</p>
          <p className="font-data text-3xl font-semibold text-[var(--ink)]">
            {postedToday} <span className="text-base text-[var(--ink-muted)]">/ {DAILY_POST_LIMIT}</span>
          </p>
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#e8dfd0]">
            <div className={`h-full rounded-full ${limitHit ? "bg-red-600" : "bg-[#9a4b24]"}`} style={{ width: `${Math.min((postedToday / DAILY_POST_LIMIT) * 100, 100)}%` }} />
          </div>
        </Card>
        <Card className="p-5">
          <p className="label-caption mb-2">Jobs in the queue</p>
          <p className="font-data text-3xl font-semibold text-[var(--ink)]">{queued}</p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">waiting or running for Woody / Becky</p>
        </Card>
        <Card className="p-5">
          <p className="label-caption mb-2">Live on website</p>
          <p className="font-data text-3xl font-semibold text-[var(--ink)]">{live.length}</p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">of {listings.length} listings</p>
        </Card>
        <Card className="p-5">
          <p className="label-caption mb-2">Unclaimed commission</p>
          <p className="font-data text-2xl font-semibold text-[var(--copper)]">{formatMoney(unclaimed)}</p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">{CURRENT_YEAR} deals not yet claimed</p>
        </Card>
      </div>

      <Card>
        <CardHeader caption="TODAY" title="What needs your attention" />
        <div className="divide-y divide-[var(--line)]">
          {tasks.map((t) => {
            const n = t.count;
            const clear = n === 0;
            return (
              <Link key={t.label} href={t.href} className="flex items-center justify-between gap-3 px-5 py-4 hover:bg-[#f3eee6] transition-colors">
                <div className="flex items-center gap-3">
                  {clear ? <CheckCircle2 size={18} className="text-green-700" /> : <AlertTriangle size={18} className={t.bad ? "text-red-600" : "text-[var(--copper)]"} />}
                  <div>
                    <p className="font-medium text-[var(--ink)]">{t.label}</p>
                    <p className="text-xs text-[var(--ink-muted)]">{n === null ? "Not set up yet" : clear ? "All clear" : t.hint}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`font-data text-lg font-semibold ${clear ? "text-[var(--ink-muted)]" : t.bad ? "text-red-600" : "text-[var(--ink)]"}`}>{n ?? "-"}</span>
                  <ArrowRight size={14} className="text-[var(--ink-muted)]" />
                </div>
              </Link>
            );
          })}
        </div>
      </Card>

      <Card className="p-6">
        <div className="flex items-center justify-between mb-5">
          <p className="label-caption">{CURRENT_YEAR} commission / target</p>
          <span className="font-data text-sm font-semibold text-[var(--copper)]">{progress.toFixed(1)}%</span>
        </div>
        <div className="w-full bg-[#e8dfd0] rounded-full h-1.5 overflow-hidden mb-6">
          <div className="h-full rounded-full bg-[#9a4b24]" style={{ width: `${progress}%` }} />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-6">
          <div>
            <p className="label-caption mb-1.5">Gross</p>
            <p className="font-data text-lg font-semibold text-[var(--ink)]">{formatMoney(gross)}</p>
          </div>
          <div>
            <p className="label-caption mb-1.5">Claimed</p>
            <p className="font-data text-lg font-semibold text-[var(--ink)]">{formatMoney(claimed)}</p>
          </div>
          <div>
            <p className="label-caption mb-1.5">Unclaimed</p>
            <p className="font-data text-lg font-semibold text-[var(--copper)]">{formatMoney(unclaimed)}</p>
          </div>
          <div>
            <p className="label-caption mb-1.5">To target ({formatMoney(SALES_TARGET)})</p>
            <p className="font-data text-lg font-semibold text-[var(--ink)]">{formatMoney(Math.max(SALES_TARGET - gross, 0))}</p>
          </div>
        </div>
        <Link href="/sales" className="mt-5 inline-flex items-center gap-1 text-sm font-medium text-[var(--copper)]">
          Open Sales <ArrowRight size={14} />
        </Link>
      </Card>

      <MatchedListings />

      <div className="grid lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader caption="RECENT ACTIVITY" title="Recent Contacts" />
          <div className="divide-y divide-[var(--line)]">
            {recentContacts.data?.map((contact) => (
              <Link key={contact.id} href={`/contacts/${contact.id}`} className="flex justify-between items-center px-6 py-4 hover:bg-[#f3eee6] transition-colors">
                <p className="font-medium text-[var(--ink)]">{contact.name}</p>
                {contact.status && <Badge status={contact.status}>{contact.status}</Badge>}
              </Link>
            ))}
            {(!recentContacts.data || recentContacts.data.length === 0) && (
              <div className="px-6 py-8 text-center text-[var(--ink-muted)] text-sm">No contacts yet.</div>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader caption="RECENT ACTIVITY" title="Recent Listings" />
          <div className="divide-y divide-[var(--line)]">
            {recentListings.data?.map((listing) => (
              <Link key={listing.id} href={`/listings/${listing.id}`} className="flex justify-between items-center px-6 py-4 hover:bg-[#f3eee6] transition-colors">
                <div>
                  <p className="font-medium text-[var(--ink)]">{listing.title}</p>
                  {listing.status && <Badge status={listing.status} className="mt-1">{listing.status}</Badge>}
                </div>
                <p className="font-data font-semibold text-[var(--ink)]">RM {Number(listing.price).toLocaleString()}</p>
              </Link>
            ))}
            {(!recentListings.data || recentListings.data.length === 0) && (
              <div className="px-6 py-8 text-center text-[var(--ink-muted)] text-sm">No listings yet.</div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
