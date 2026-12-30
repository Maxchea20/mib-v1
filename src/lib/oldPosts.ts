/*
|--------------------------------------------------------------------------
| OLD FACEBOOK POSTS (pure helpers, unit-tested)
|--------------------------------------------------------------------------
|
| Every Facebook group post Woody makes is recorded in facebook_posts with its link. After
| two weeks a post is "due": MIB lists it, you tick the ones to remove, and press Delete, which
| sends one facebook_delete_post job per post to Woody. A post with no saved link is never
| listed for deletion (there is nothing safe to open). The worker reads the post first: one with a like or a
| comment is kept, noted as "Kept: ...", and not offered again.
|
*/

export const OLD_AFTER_DAYS = 14;
const DAY_MS = 86_400_000;

export type PostRow = {
  id: number;
  listing_id: number | null;
  group_url: string;
  post_url: string | null;
  status: string;
  posted_at: string;
  removed_at?: string | null;
  error?: string | null;
  /** 'page' = Patty posted it as the page; anything else = Woody, as the profile. */
  posted_as?: string | null;
};

const POST_LINK = /^https?:\/\/(?:www\.|m\.|web\.)?facebook\.com\/groups\/[^/?#]+\/(?:posts|permalink)\/\d+/i;

/** A saved link the worker may open to delete: a Facebook group post link only. */
export const isPostLink = (url: string | null | undefined): boolean => POST_LINK.test((url ?? "").trim());

/** Whole days since the post went out (0 for a bad date). */
export function ageDays(postedAt: string | null | undefined, now: number): number {
  const t = postedAt ? Date.parse(postedAt) : NaN;
  return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / DAY_MS)) : 0;
}

/** The worker found likes or comments on it and left it up (it writes "Kept: ..." in the post's note). */
export const isKept = (post: Pick<PostRow, "status" | "error">): boolean => post.status === "posted" && (post.error ?? "").startsWith("Kept:");

/** The posts the owner may be offered for deletion: 14+ days old, with a real link, still up (or a failed delete to retry). */
export function isDue(post: Pick<PostRow, "status" | "post_url" | "posted_at" | "error">, now: number, days = OLD_AFTER_DAYS): boolean {
  if (isKept(post)) return false;
  if (post.status !== "posted" && post.status !== "remove_failed") return false;
  if (!isPostLink(post.post_url)) return false;
  const t = Date.parse(post.posted_at);
  return Number.isFinite(t) && now - t >= days * DAY_MS;
}

export type Summary = { due: number; notYetDue: number; noLink: number; removing: number; removed: number; kept: number };

export function summarize(posts: PostRow[], now: number, days = OLD_AFTER_DAYS): Summary {
  const s: Summary = { due: 0, notYetDue: 0, noLink: 0, removing: 0, removed: 0, kept: 0 };
  for (const p of posts) {
    if (p.status === "removed") s.removed++;
    else if (p.status === "removing") s.removing++;
    else if (isKept(p)) s.kept++;
    else if (!isPostLink(p.post_url)) s.noLink++;
    else if (isDue(p, now, days)) s.due++;
    else s.notYetDue++;
  }
  return s;
}

/** Oldest first: the posts that have been up longest are offered at the top. */
export const sortDue = (posts: PostRow[]): PostRow[] =>
  [...posts].sort((a, b) => Date.parse(a.posted_at) - Date.parse(b.posted_at));

/** Only ids that are due and not repeated: what the delete route is willing to send. */
export function pickDeletable(posts: PostRow[], ids: number[], now: number, days = OLD_AFTER_DAYS): PostRow[] {
  const want = new Set(ids);
  return posts.filter((p) => want.has(p.id) && isDue(p, now, days));
}
