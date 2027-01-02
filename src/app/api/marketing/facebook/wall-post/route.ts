import { NextResponse } from "next/server";

import { requireUser } from "@/lib/apiAuth";
import { createClient } from "@/lib/supabase/server";
import { loadWallJobs, wallJob, wallLock } from "@/lib/wallPosts";
import { PAGE_WORKER, POSTING_WORKER_NAMES, type PostAs } from "@/lib/workerRoles";

const fail = (error: string, status: number) => NextResponse.json({ success: false, error }, { status });

/** One job: Woody posts the listing on the profile's own wall, or Patty on the page's. Nothing goes to a group. */
export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  const supabase = await createClient();

  try {
    const body = await request.json();

    const listingId = Number(body?.listingId);
    const message = typeof body?.message === "string" ? body.message.trim() : "";
    const imageUrls: string[] = Array.isArray(body?.imageUrls) ? body.imageUrls.filter((u: unknown): u is string => typeof u === "string" && u.trim() !== "") : [];

    if (!Number.isSafeInteger(listingId) || listingId <= 0) return fail("Listing ID is required.", 400);
    if (body?.postAs !== "profile" && body?.postAs !== "page") return fail("Choose your profile or your page.", 400);
    if (!message) return fail("The caption is empty.", 400);
    if (imageUrls.length === 0) return fail("Please select at least one photo.", 400);

    const by: PostAs = body.postAs;
    const now = Date.now();
    let scheduledAt: string | null = null;
    if (body?.scheduledAt) {
      const time = Date.parse(String(body.scheduledAt));
      if (!Number.isFinite(time)) return fail("Invalid scheduled date/time.", 400);
      if (time <= now) return fail("Scheduled time must be in the future.", 400);
      scheduledAt = new Date(time).toISOString();
    }

    const { jobs, error: lookupError } = await loadWallJobs(supabase, listingId, by);
    if (lookupError) {
      console.error("Wall post lookup error:", lookupError);
      return fail("Could not check when this listing was last posted, so nothing was sent. Please try again.", 500);
    }
    const locked = wallLock(jobs, by, scheduledAt ? Date.parse(scheduledAt) : now, now);
    if (locked) return fail(`${locked} Nothing was sent.`, 409);

    const name = by === "page" ? "Patty" : "Woody";
    const { data: worker, error: workerError } = await supabase
      .from("desktop_workers")
      .select("id")
      .eq("status", "online")
      .in("worker_name", by === "page" ? [PAGE_WORKER] : POSTING_WORKER_NAMES)
      .order("last_seen", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (workerError) return fail(`Could not find ${name}. Nothing was sent.`, 500);
    if (!worker) return fail(`${name} is not online. Nothing was sent.`, 503);

    const { data: job, error: jobError } = await supabase
      .from("desktop_jobs")
      .insert({
        worker_id: worker.id,
        job_type: wallJob(by),
        payload: { listing_id: listingId, message, image_urls: imageUrls },
        status: "queued",
        scheduled_at: scheduledAt,
      })
      .select("id")
      .single();
    if (jobError) {
      console.error("Wall post job error:", jobError);
      return fail("Could not send the post to the worker.", 500);
    }

    return NextResponse.json({ success: true, jobId: job.id, scheduledAt });
  } catch (error) {
    console.error("Wall post API error:", error);
    return fail("Unexpected error. Nothing was sent.", 500);
  }
}
