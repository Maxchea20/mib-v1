import { NextResponse } from "next/server";
import { PAGE_DELETE_JOB, PAGE_WORKER, POSTING_WORKER_NAMES } from "@/lib/workerRoles";
import { requireUser } from "@/lib/apiAuth";
import { createClient } from "@/lib/supabase/server";
import { pickDeletable, type PostRow } from "@/lib/oldPosts";

/*
| Sends "delete this old Facebook post" jobs to Woody (or Patty, for page posts). Only posts that are 14+ days old, still up
| and have a saved post link are accepted, whatever the browser sent. Each post gets one job; its
| record is marked "removing" so it cannot be sent twice. The worker deletes it only when it has no likes and no comments,
| then marks it removed, kept or failed.
*/

const MAX_PER_REQUEST = 100;
const COLUMNS = "id, listing_id, group_url, post_url, status, posted_at, posted_as, error";

export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  const supabase = await createClient();

  try {
    const body = await request.json().catch(() => ({}));
    const ids: number[] = Array.isArray(body?.ids)
      ? Array.from(new Set((body.ids as unknown[]).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0)))
      : [];

    if (ids.length === 0) {
      return NextResponse.json({ success: false, error: "Tick at least one post." }, { status: 400 });
    }
    if (ids.length > MAX_PER_REQUEST) {
      return NextResponse.json({ success: false, error: `Delete at most ${MAX_PER_REQUEST} posts at a time.` }, { status: 400 });
    }

    const { data: rows, error: readError } = await supabase.from("facebook_posts").select(COLUMNS).in("id", ids);
    if (readError) {
      const missing = /facebook_posts/.test(readError.message) && /does not exist|schema cache/i.test(readError.message);
      return NextResponse.json(
        { success: false, error: missing ? "The facebook_posts table is not set up yet. Run supabase/audit/14_facebook_posts.sql once in Supabase." : "Could not read the posts." },
        { status: missing ? 503 : 500 }
      );
    }

    const allowed = pickDeletable((rows ?? []) as PostRow[], ids, Date.now());
    if (allowed.length === 0) {
      return NextResponse.json({ success: false, error: "None of those posts can be deleted now (they must be 14+ days old, still up, with no likes or comments found, and have a saved link)." }, { status: 400 });
    }

    // Only whoever made a post can delete it: page posts go to Patty, the rest to Woody.
    const findWorker = (names: string[]) =>
      supabase
        .from("desktop_workers")
        .select("id, worker_name")
        .eq("status", "online")
        .in("worker_name", names)
        .order("last_seen", { ascending: false })
        .limit(1)
        .maybeSingle();

    const needsPatty = allowed.some((p) => p.posted_as === "page");
    const needsWoody = allowed.some((p) => p.posted_as !== "page");
    const [woody, patty] = await Promise.all([
      needsWoody ? findWorker(POSTING_WORKER_NAMES) : null,
      needsPatty ? findWorker([PAGE_WORKER]) : null,
    ]);

    if (woody?.error || patty?.error) return NextResponse.json({ success: false, error: "Failed to find the workers." }, { status: 500 });
    if (needsWoody && !woody?.data) return NextResponse.json({ success: false, error: "Woody (the posting worker) is not online." }, { status: 503 });
    if (needsPatty && !patty?.data) return NextResponse.json({ success: false, error: "Patty (the page worker) is not online. Untick the page posts, or start her first." }, { status: 503 });

    // Claim the posts first so a double click cannot send the same post twice.
    const { data: claimed, error: claimError } = await supabase
      .from("facebook_posts")
      .update({ status: "removing", error: null })
      .in("id", allowed.map((p) => p.id))
      .in("status", ["posted", "remove_failed"])
      .select("id");
    if (claimError) return NextResponse.json({ success: false, error: "Could not reserve the posts for deletion." }, { status: 500 });

    const claimedIds = new Set((claimed ?? []).map((r: { id: number }) => r.id));
    const toSend = allowed.filter((p) => claimedIds.has(p.id));
    if (toSend.length === 0) {
      return NextResponse.json({ success: false, error: "Those posts are already being deleted." }, { status: 409 });
    }

    const jobs = toSend.map((p) => ({
      worker_id: p.posted_as === "page" ? patty?.data?.id : woody?.data?.id,
      job_type: p.posted_as === "page" ? PAGE_DELETE_JOB : "facebook_delete_post",
      payload: { post_row_id: p.id, post_url: p.post_url, group_url: p.group_url, listing_id: p.listing_id },
      status: "queued",
    }));

    const { data: created, error: jobsError } = await supabase.from("desktop_jobs").insert(jobs).select("id");
    if (jobsError) {
      // Put the posts back so they can be tried again.
      await supabase.from("facebook_posts").update({ status: "posted" }).in("id", toSend.map((p) => p.id)).eq("status", "removing");
      return NextResponse.json({ success: false, error: "Failed to create the delete jobs." }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      jobCount: created?.length ?? 0,
      skipped: ids.length - toSend.length,
      message: "Delete jobs sent. They are checked one at a time; posts with likes or comments are kept.",
    });
  } catch (error) {
    console.error("Remove old Facebook posts API error:", error);
    return NextResponse.json({ success: false, error: "Unexpected error while sending the delete jobs." }, { status: 500 });
  }
}
