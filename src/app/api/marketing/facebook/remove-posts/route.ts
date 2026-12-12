import { NextResponse } from "next/server";
import { choosePostingWorker } from "@/lib/workerRoles";
import { requireUser } from "@/lib/apiAuth";
import { createClient } from "@/lib/supabase/server";
import { pickDeletable, type PostRow } from "@/lib/oldPosts";

/*
| Sends "delete this old Facebook post" jobs to Woody. Only posts that are 14+ days old, still up
| and have a saved post link are accepted, whatever the browser sent. Each post gets one job; its
| record is marked "removing" so it cannot be sent twice. Woody marks it removed (or failed).
*/

const MAX_PER_REQUEST = 100;
const COLUMNS = "id, listing_id, group_url, post_url, status, posted_at";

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
      return NextResponse.json({ success: false, error: "None of those posts can be deleted now (they must be 14+ days old, still up, and have a saved link)." }, { status: 400 });
    }

    // A post must be deleted by the Facebook account that made it. Find that worker through the job that posted it.
    const { data: workerRows, error: workerError } = await supabase
      .from("desktop_workers")
      .select("id, worker_name, status, last_seen");
    if (workerError) return NextResponse.json({ success: false, error: "Failed to find the posting workers." }, { status: 500 });

    const { data: jobLinks } = await supabase.from("facebook_posts").select("id, job_id").in("id", allowed.map((p) => p.id));
    const jobIds = Array.from(new Set((jobLinks ?? []).map((r: { job_id: string | null }) => r.job_id).filter((v): v is string => !!v)));
    const { data: jobRows } = jobIds.length ? await supabase.from("desktop_jobs").select("id, worker_id").in("id", jobIds) : { data: [] };
    const workerOfJob = new Map<string, string | number>((jobRows ?? []).map((j: { id: string | number; worker_id: string | number }) => [String(j.id), j.worker_id]));
    const jobOfPost = new Map<number, string | null>((jobLinks ?? []).map((r: { id: number; job_id: string | null }) => [r.id, r.job_id]));

    const now = Date.now();
    const target = new Map<number, string | number>();
    const offline = new Set<string>();
    for (const p of allowed) {
      const jobId = jobOfPost.get(p.id);
      const owner = jobId ? workerOfJob.get(String(jobId)) : undefined;
      const choice = choosePostingWorker(workerRows ?? [], now, { requestedId: owner ?? null });
      if (choice.ok) target.set(p.id, choice.worker.id);
      else offline.add(choice.error);
    }
    const sendable = allowed.filter((p) => target.has(p.id));
    if (sendable.length === 0) {
      const why = Array.from(offline)[0] ?? "Woody (the posting worker) is not online.";
      return NextResponse.json({ success: false, error: `${why} A post is deleted by the account that made it.` }, { status: 503 });
    }

    // Claim the posts first so a double click cannot send the same post twice.
    const { data: claimed, error: claimError } = await supabase
      .from("facebook_posts")
      .update({ status: "removing", error: null })
      .in("id", sendable.map((p) => p.id))
      .in("status", ["posted", "remove_failed"])
      .select("id");
    if (claimError) return NextResponse.json({ success: false, error: "Could not reserve the posts for deletion." }, { status: 500 });

    const claimedIds = new Set((claimed ?? []).map((r: { id: number }) => r.id));
    const toSend = sendable.filter((p) => claimedIds.has(p.id));
    if (toSend.length === 0) {
      return NextResponse.json({ success: false, error: "Those posts are already being deleted." }, { status: 409 });
    }

    const jobs = toSend.map((p) => ({
      worker_id: target.get(p.id),
      job_type: "facebook_delete_post",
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
      workers: Array.from(new Set(toSend.map((p) => String(target.get(p.id))))).length,
      message: offline.size > 0 ? "Delete jobs sent. Some posts were left because the worker that made them is not online." : "Delete jobs sent to the workers that made the posts. They remove them one at a time, with a pause between.",
    });
  } catch (error) {
    console.error("Remove old Facebook posts API error:", error);
    return NextResponse.json({ success: false, error: "Unexpected error while sending the delete jobs." }, { status: 500 });
  }
}
