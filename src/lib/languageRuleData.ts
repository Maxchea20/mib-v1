import type { SupabaseClient } from "@supabase/supabase-js";
import { RULE_DAYS, type Posting } from "./languageRule";
import { PAGE_POST_JOB } from "./workerRoles";

const POST_JOBS = ["facebook_group_post", PAGE_POST_JOB];

/** Everything that counts for the language rule and the 14-day lock: this listing's recent posts still up, plus jobs waiting or running. */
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
