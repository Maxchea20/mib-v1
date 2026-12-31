/*
| Which listings are already on the Google Business profile, or waiting to go up.
| Known from the finished "google_business_post" jobs. Test runs and failed posts do not count.
*/

import type { SupabaseClient } from "@supabase/supabase-js";

export type GoogleJob = {
  payload: { listing_id?: number | string; dry_run?: boolean } | null;
  status: string | null;
  created_at: string | null;
  completed_at: string | null;
};
export type GooglePosted = { state: "posted" | "waiting"; at: string | null };

/** A job still "processing" after this long was cut off, so it does not hold the listing. */
const STUCK_MS = 24 * 3_600_000;

export function googlePosted(jobs: GoogleJob[], now: number): Map<number, GooglePosted> {
  const found = new Map<number, GooglePosted>();
  for (const job of jobs) {
    const id = Number(job.payload?.listing_id);
    if (!Number.isInteger(id) || id <= 0 || job.payload?.dry_run === true) continue;
    if (job.status === "completed") {
      const before = found.get(id);
      const at = job.completed_at ?? job.created_at;
      if (before?.state !== "posted" || (at ?? "") > (before.at ?? "")) found.set(id, { state: "posted", at });
    } else if (job.status === "queued" || (job.status === "processing" && now - Date.parse(job.created_at ?? "") < STUCK_MS)) {
      if (!found.has(id)) found.set(id, { state: "waiting", at: null });
    }
  }
  return found;
}

/** All listings, or only the one given. */
export async function loadGooglePosted(supabase: SupabaseClient, listingId?: number): Promise<{ posted: Map<number, GooglePosted>; error: string | null }> {
  let query = supabase
    .from("desktop_jobs")
    .select("payload, status, created_at, completed_at")
    .eq("job_type", "google_business_post")
    .in("status", ["completed", "queued", "processing"])
    .order("created_at", { ascending: false })
    .limit(1000);
  if (listingId !== undefined) query = query.eq("payload->>listing_id", String(listingId));
  const { data, error } = await query;
  return { posted: googlePosted((data ?? []) as GoogleJob[], Date.now()), error: error?.message ?? null };
}
