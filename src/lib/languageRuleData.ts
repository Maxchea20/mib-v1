import type { SupabaseClient } from "@supabase/supabase-js";
import { RULE_DAYS, type Posting } from "./languageRule";
import type { DayPost } from "./repeatLock";
import { PAGE_POST_JOB, type PostAs } from "./workerRoles";

const POST_JOBS = ["facebook_group_post", PAGE_POST_JOB];

/** Everything that counts for the language rule and the 14-day group lock: this listing's recent posts still up, plus jobs waiting or running. */
export async function loadPostings(supabase: SupabaseClient, listingId: number, now = Date.now()): Promise<{ postings: Posting[]; error: string | null }> {
  const since = new Date(now - RULE_DAYS * 86_400_000).toISOString();
  // A job marked "processing" for over a day is a leftover from a closed app, not a post on its way.
  const dayAgo = new Date(now - 86_400_000).toISOString();
  const jobs = () => supabase.from("desktop_jobs").select("job_type, payload, created_at, scheduled_at").in("job_type", POST_JOBS).eq("payload->>listing_id", String(listingId)).limit(1000);

  const [posts, queued, running] = await Promise.all([
    supabase.from("facebook_posts").select("group_url, posted_as, posted_at").eq("listing_id", listingId).neq("status", "removed").gte("posted_at", since).order("posted_at", { ascending: true }).limit(1000),
    jobs().eq("status", "queued"),
    jobs().eq("status", "processing").gte("created_at", dayAgo),
  ]);

  const error = posts.error ?? queued.error ?? running.error;
  if (error) return { postings: [], error: error.message };

  return {
    error: null,
    postings: [
      ...(posts.data ?? []).map((p): Posting => ({ groupUrl: p.group_url, by: p.posted_as === "page" ? "page" : "profile", at: p.posted_at })),
      ...[...(queued.data ?? []), ...(running.data ?? [])].map(
        (j): Posting => ({ groupUrl: (j.payload as { group_url?: string } | null)?.group_url, by: j.job_type === PAGE_POST_JOB ? "page" : "profile", at: j.created_at, goesOutAt: j.scheduled_at ?? j.created_at, waiting: true })
      ),
    ],
  };
}

/** Every group post of any listing by this poster around this time, sent or waiting, for the daily limits (see repeatLock.ts). Deleted posts count too. */
export async function loadDayPosts(supabase: SupabaseClient, by: PostAs, target: number): Promise<{ posts: DayPost[]; error: string | null }> {
  // The whole Malaysian day plus the 4 hours on each side of it.
  const from = new Date(target - 28 * 3_600_000).toISOString();
  const to = new Date(target + 28 * 3_600_000).toISOString();
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
  const jobs = () =>
    supabase
      .from("desktop_jobs")
      .select("payload, created_at, scheduled_at")
      .eq("job_type", by === "page" ? PAGE_POST_JOB : "facebook_group_post")
      .or(`scheduled_at.is.null,and(scheduled_at.gte."${from}",scheduled_at.lte."${to}")`)
      .order("created_at", { ascending: true })
      .limit(1000);
  const sent = supabase.from("facebook_posts").select("listing_id, posted_at").gte("posted_at", from).lte("posted_at", to).order("posted_at", { ascending: true }).limit(1000);

  const [posts, queued, running] = await Promise.all([
    by === "page" ? sent.eq("posted_as", "page") : sent.or("posted_as.is.null,posted_as.neq.page"),
    jobs().eq("status", "queued"),
    jobs().eq("status", "processing").gte("created_at", dayAgo),
  ]);
  const error = posts.error ?? queued.error ?? running.error;
  if (error) return { posts: [], error: error.message };

  return {
    error: null,
    posts: [
      ...(posts.data ?? []).map((p): DayPost => ({ listingId: Number(p.listing_id), by, at: Date.parse(p.posted_at) })),
      ...[...(queued.data ?? []), ...(running.data ?? [])].map(
        (j): DayPost => ({ listingId: Number((j.payload as { listing_id?: number | string } | null)?.listing_id), by, at: Date.parse(j.scheduled_at ?? j.created_at) })
      ),
    ],
  };
}
