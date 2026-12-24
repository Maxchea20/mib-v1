/*
| POSTING HISTORY (pure, unit-tested)
| Turns the three places posts are recorded into one list that a calendar can show:
|   - share_log        a reel/post shared on a platform (Instagram, TikTok, Facebook, ...)
|   - facebook_posts   a post the group worker made in a Facebook group
|   - calendar_ticks   a day you ticked on the Posting calendar ("reel:12", "groups:12")
| Dates are Malaysia time (UTC+8). Nothing here is written back anywhere.
*/

const MY_OFFSET_MS = 8 * 3_600_000;
const DAY_MS = 86_400_000;

export type HistoryKind = "share" | "group" | "tick";

export type HistoryEntry = {
  /** Malaysia date, YYYY-MM-DD. */
  day: string;
  /** Time of day HH:MM (Malaysia), empty for a tick. */
  time: string;
  listingId: number | null;
  /** Tip idea key when the post was an idea, not a listing. */
  ideaKey: string | null;
  kind: HistoryKind;
  /** Where: "Instagram", "Facebook group: <name>", "Reel (ticked)". */
  where: string;
  /** For group posts: the group link. */
  groupUrl?: string;
  postUrl?: string | null;
  /** posted | removed ... for group posts. */
  status?: string;
};

export type ShareRow = { property_id: number | null; idea_key: string | null; platform: string; shared_at: string };
export type GroupPostRow = { listing_id: number | null; group_url: string; post_url?: string | null; status: string; posted_at: string };
export type TickRow = { day: string; item_key: string; status: string };

const PLATFORM_LABEL: Record<string, string> = {
  instagram: "Instagram", tiktok: "TikTok", threads: "Threads", xiaohongshu: "Red Book", douyin: "Douyin", facebook: "Facebook", whatsapp: "WhatsApp",
};

export const myDay = (ms: number): string => new Date(ms + MY_OFFSET_MS).toISOString().slice(0, 10);
const myTime = (ms: number): string => new Date(ms + MY_OFFSET_MS).toISOString().slice(11, 16);

export const shortGroup = (u: string): string => u.replace(/^https?:\/\/(www\.)?facebook\.com\/groups\//i, "").replace(/\/+$/, "");

export function buildHistory(input: { shares: ShareRow[]; groupPosts: GroupPostRow[]; ticks: TickRow[]; groupNames?: Map<string, string> }): HistoryEntry[] {
  const out: HistoryEntry[] = [];
  for (const s of input.shares) {
    const ms = Date.parse(s.shared_at);
    if (!Number.isFinite(ms)) continue;
    out.push({ day: myDay(ms), time: myTime(ms), listingId: s.property_id, ideaKey: s.idea_key, kind: "share", where: PLATFORM_LABEL[s.platform] ?? s.platform });
  }
  for (const g of input.groupPosts) {
    const ms = Date.parse(g.posted_at);
    if (!Number.isFinite(ms) || g.status === "pending") continue;
    const name = input.groupNames?.get(g.group_url) || shortGroup(g.group_url);
    out.push({ day: myDay(ms), time: myTime(ms), listingId: g.listing_id, ideaKey: null, kind: "group", where: `Facebook group: ${name}`, groupUrl: g.group_url, postUrl: g.post_url ?? null, status: g.status });
  }
  for (const t of input.ticks) {
    const m = /^(reel|groups|idea):(.+)$/.exec(t.item_key);
    if (!m) continue;
    const id = Number(m[2]);
    const isListing = m[1] !== "idea" && Number.isInteger(id);
    out.push({
      day: t.day, time: "", listingId: isListing ? id : null, ideaKey: m[1] === "idea" ? m[2] : null, kind: "tick",
      where: `${m[1] === "reel" ? "Reel" : m[1] === "groups" ? "Facebook groups" : "Tip idea"} (${t.status === "scheduled" ? "scheduled" : "ticked as posted"})`,
    });
  }
  return out.sort((a, b) => (a.day === b.day ? b.time.localeCompare(a.time) : b.day.localeCompare(a.day)));
}

export function byDay(entries: HistoryEntry[]): Map<string, HistoryEntry[]> {
  const m = new Map<string, HistoryEntry[]>();
  for (const e of entries) m.set(e.day, [...(m.get(e.day) ?? []), e]);
  return m;
}

/** "today", "yesterday", "3 days ago" between two Malaysia dates. */
export function agoText(day: string, today: string): string {
  const d = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / DAY_MS);
  if (d <= 0) return d === 0 ? "today" : `in ${-d} day${d === -1 ? "" : "s"}`;
  if (d === 1) return "yesterday";
  return `${d} days ago`;
}

export type ListingSummary = { listingId: number; last: HistoryEntry; total: number; places: string[] };

/** Per listing: when and where it was last posted, how many posts, and the places used. Most recent first. */
export function summariseListings(entries: HistoryEntry[]): ListingSummary[] {
  const m = new Map<number, HistoryEntry[]>();
  for (const e of entries) if (e.listingId !== null && e.status !== "removed") m.set(e.listingId, [...(m.get(e.listingId) ?? []), e]);
  return [...m.entries()]
    .map(([listingId, list]) => ({ listingId, last: list[0], total: list.length, places: [...new Set(list.map((x) => (x.kind === "group" ? "Facebook groups" : x.where.replace(/ \(.*\)$/, ""))))] }))
    .sort((a, b) => (a.last.day === b.last.day ? b.last.time.localeCompare(a.last.time) : b.last.day.localeCompare(a.last.day)));
}

/** Weeks (Mon..Sun) of a month as arrays of YYYY-MM-DD or null for padding. month is 0-11. */
export function monthGrid(year: number, month: number): (string | null)[][] {
  const first = new Date(Date.UTC(year, month, 1));
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  const cells: (string | null)[] = Array(lead).fill(null);
  for (let d = 1; d <= days; d++) cells.push(new Date(Date.UTC(year, month, d)).toISOString().slice(0, 10));
  while (cells.length % 7) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** "Facebook groups ×8, Instagram" for a set of posts of one listing. */
export function placesText(items: HistoryEntry[]): string {
  const n = new Map<string, number>();
  for (const e of items) {
    const label = e.kind === "group" ? "Facebook groups" : e.where.replace(/ \(.*\)$/, "");
    n.set(label, (n.get(label) ?? 0) + 1);
  }
  return [...n.entries()].map(([k, v]) => (v > 1 ? `${k} ×${v}` : k)).join(", ");
}

export type ListingGroup = { key: string; listingId: number | null; ideaKey: string | null; items: HistoryEntry[] };

/** One group per listing (or tip idea), in the order first seen. */
export function groupByListing(entries: HistoryEntry[]): ListingGroup[] {
  const m = new Map<string, ListingGroup>();
  for (const e of entries) {
    const key = e.listingId !== null ? `l${e.listingId}` : `i${e.ideaKey ?? "?"}`;
    const g = m.get(key) ?? { key, listingId: e.listingId, ideaKey: e.ideaKey, items: [] };
    g.items.push(e);
    m.set(key, g);
  }
  return [...m.values()];
}
