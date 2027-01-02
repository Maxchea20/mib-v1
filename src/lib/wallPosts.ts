/*
|--------------------------------------------------------------------------
| POSTS ON MY OWN PROFILE (Woody) AND ON MY PAGE (Patty)
|--------------------------------------------------------------------------
|
| Not group posts: one post on the profile's or the page's own wall. The same listing waits
| 14 days before it goes on the same wall again. The profile and the page count separately.
| The rows are the jobs themselves (desktop_jobs).
|
*/

import type { SupabaseClient } from "@supabase/supabase-js";
import { LOCK_DAYS } from "./repeatLock";
import { PAGE_WALL_JOB, PROFILE_WALL_JOB, type PostAs } from "./workerRoles";

export const wallJob = (by: PostAs): string => (by === "page" ? PAGE_WALL_JOB : PROFILE_WALL_JOB);

export type WallJob = {
  status: string | null;
  created_at: string | null;
  scheduled_at: string | null;
  completed_at: string | null;
};

const DAY_MS = 86_400_000;
const LOCK_MS = LOCK_DAYS * DAY_MS;
const WHEN = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", timeZone: "Asia/Kuala_Lumpur" });

/** Why this listing cannot go on this wall at this time, in plain words, or null when it can. */
export function wallLock(jobs: WallJob[], by: PostAs, target: number, now: number): string | null {
  const wall = by === "page" ? "your page" : "your profile";
  for (const job of jobs) {
    const made = Date.parse(job.created_at ?? "");
    const waiting = job.status === "queued";
    // A job marked "processing" for over a day is a leftover from a closed app.
    const running = job.status === "processing" && now - made < DAY_MS;
    if (!waiting && !running && job.status !== "completed") continue;

    const at = Date.parse((job.status === "completed" ? job.completed_at : job.scheduled_at) ?? job.created_at ?? "");
    if (!Number.isFinite(at) || Math.abs(target - at) >= LOCK_MS) continue;
    return job.status === "completed"
      ? `This listing went on ${wall} on ${WHEN.format(at)}. It can go again from ${WHEN.format(at + LOCK_MS)}.`
      : `This listing is already waiting to go on ${wall} (${WHEN.format(at)}).`;
  }
  return null;
}

export async function loadWallJobs(supabase: SupabaseClient, listingId: number, by: PostAs): Promise<{ jobs: WallJob[]; error: string | null }> {
  const { data, error } = await supabase
    .from("desktop_jobs")
    .select("status, created_at, scheduled_at, completed_at")
    .eq("job_type", wallJob(by))
    .eq("payload->>listing_id", String(listingId))
    .in("status", ["completed", "queued", "processing"])
    .order("created_at", { ascending: false })
    .limit(50);
  return { jobs: (data ?? []) as WallJob[], error: error?.message ?? null };
}
