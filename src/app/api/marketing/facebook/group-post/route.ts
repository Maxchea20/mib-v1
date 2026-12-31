import { NextResponse } from "next/server";
import { PAGE_POST_JOB, PAGE_WORKER, POSTING_WORKER_NAMES, postAsFrom } from "@/lib/workerRoles";

import { blockedText, groupKey, isBlocked, sideOwners } from "@/lib/languageRule";
import { loadDayPosts, loadPostings } from "@/lib/languageRuleData";
import { dayLimit, lockedGroups, LOCK_DAYS, MAX_GROUPS } from "@/lib/repeatLock";
import { requireUser } from "@/lib/apiAuth";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  const supabase = await createClient();

  try {
    const body = await request.json();

    /*
    |--------------------------------------------------------------------------
    | INPUT
    |--------------------------------------------------------------------------
    */

    const listingId =
      body?.listingId !== undefined &&
      body?.listingId !== null
        ? Number(body.listingId)
        : null;

    const groupUrls = Array.isArray(
      body?.groupUrls
    )
      ? Array.from(
          new Set(
            body.groupUrls.filter(
              (url: unknown): url is string =>
                typeof url === "string" &&
                url.trim() !== ""
            ).map(
              (url: string) =>
                url.trim()
            )
          )
        )
      : [];

    const message =
      typeof body?.message === "string"
        ? body.message.trim()
        : "";

    const imageUrls = Array.isArray(
      body?.imageUrls
    )
      ? body.imageUrls.filter(
          (url: unknown): url is string =>
            typeof url === "string" &&
            url.trim() !== ""
        )
      : [];

    // "page" = Patty posts as the page; anything else = Woody posts as the profile.
    const asPage = postAsFrom(body?.postAs) === "page";
    const workerLabel = asPage ? "Patty (the page worker)" : "Woody (the posting worker)";

    const scheduledAt =
      typeof body?.scheduledAt === "string" &&
      body.scheduledAt.trim() !== ""
        ? body.scheduledAt.trim()
        : null;

    /*
    |--------------------------------------------------------------------------
    | VALIDATION
    |--------------------------------------------------------------------------
    */

    if (
      listingId === null ||
      !Number.isFinite(listingId)
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Listing ID is required.",
        },
        { status: 400 }
      );
    }

    if (
      groupUrls.length === 0
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Please select at least one Facebook Group.",
        },
        { status: 400 }
      );
    }

    if (groupUrls.length > MAX_GROUPS) {
      return NextResponse.json(
        { success: false, error: `One listing can go to ${MAX_GROUPS} groups at a time, and ${groupUrls.length} were ticked. Nothing was sent.` },
        { status: 400 }
      );
    }

    if (!message) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Facebook Group post message is required.",
        },
        { status: 400 }
      );
    }

    if (
      imageUrls.length === 0
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            "At least one image is required.",
        },
        { status: 400 }
      );
    }

    /*
    |--------------------------------------------------------------------------
    | VALIDATE SCHEDULE
    |--------------------------------------------------------------------------
    */

    let scheduledTimestamp:
      string | null = null;

    if (scheduledAt) {
      const parsed =
        new Date(scheduledAt);

      if (
        Number.isNaN(
          parsed.getTime()
        )
      ) {
        return NextResponse.json(
          {
            success: false,
            error:
              "Invalid scheduled date/time.",
          },
          { status: 400 }
        );
      }

      scheduledTimestamp =
        parsed.toISOString();

      if (
        parsed.getTime() <=
        Date.now()
      ) {
        return NextResponse.json(
          {
            success: false,
            error:
              "Scheduled time must be in the future.",
          },
          { status: 400 }
        );
      }
    }

    /*
    |--------------------------------------------------------------------------
    | LANGUAGE RULE (see lib/languageRule.ts)
    |--------------------------------------------------------------------------
    */

    const poster = asPage ? "page" : "profile";
    const target = scheduledTimestamp ? Date.parse(scheduledTimestamp) : Date.now();

    const [{ postings, error: postingsError }, { posts: dayPosts, error: dayError }, { data: groupRows, error: groupsError }] = await Promise.all([
      loadPostings(supabase, listingId),
      loadDayPosts(supabase, poster, target),
      supabase.from("facebook_groups").select("group_url, language"),
    ]);

    if (postingsError || dayError || groupsError) {
      console.error("Language rule lookup error:", postingsError ?? dayError ?? groupsError);
      return NextResponse.json(
        { success: false, error: "Could not check where this listing was already posted, so nothing was sent. Please try again." },
        { status: 500 }
      );
    }

    // The posting limits (see lib/repeatLock.ts)
    const limit = dayLimit(dayPosts, poster, listingId, target);
    if (limit) {
      return NextResponse.json({ success: false, error: `${limit} Nothing was sent.` }, { status: 409 });
    }

    const locked = lockedGroups(postings, poster, target);
    const repeated = groupUrls.filter((url) => locked.has(groupKey(url as string)));
    if (repeated.length > 0) {
      return NextResponse.json(
        { success: false, error: `${repeated.length} of the ticked groups got this listing in the last ${LOCK_DAYS} days or have it waiting. Untick them and pick other groups. Nothing was sent.` },
        { status: 409 }
      );
    }

    const owners = sideOwners(postings, groupRows ?? [], Date.now());
    const languages = new Map((groupRows ?? []).map((g) => [groupKey(g.group_url), g.language]));
    const blocked = groupUrls.filter((url) => isBlocked(owners, poster, languages.get(groupKey(url as string))));

    if (blocked.length > 0) {
      return NextResponse.json(
        { success: false, error: `${blockedText(owners, poster)} ${blocked.length} of the ticked groups are blocked. Nothing was sent.` },
        { status: 409 }
      );
    }

    /*
    |--------------------------------------------------------------------------
    | FIND ONLINE DESKTOP WORKER
    |--------------------------------------------------------------------------
    */

    const {
      data: worker,
      error: workerError,
    } = await supabase
      .from("desktop_workers")
      .select(
        "id, worker_name, status, last_seen"
      )
      .eq(
        "status",
        "online"
      ).in("worker_name", asPage ? [PAGE_WORKER] : POSTING_WORKER_NAMES)
      .order(
        "last_seen",
        {
          ascending: false,
        }
      )
      .limit(1)
      .maybeSingle();

    if (workerError) {
      console.error(
        "Desktop worker lookup error:",
        workerError
      );

      return NextResponse.json(
        {
          success: false,
          error:
            `Failed to find ${workerLabel}.`,
        },
        { status: 500 }
      );
    }

    if (!worker) {
      return NextResponse.json(
        {
          success: false,
          error:
            `${workerLabel} is not online.`,
        },
        { status: 503 }
      );
    }

    console.log(
      "MIB Desktop worker selected:",
      worker.id
    );

    /*
    |--------------------------------------------------------------------------
    | CREATE ONE JOB PER FACEBOOK GROUP
    |--------------------------------------------------------------------------
    */

    const jobs = groupUrls.map(
      (groupUrl) => ({
        worker_id:
          worker.id,

        job_type:
          asPage ? PAGE_POST_JOB : "facebook_group_post",

        payload: {
          listing_id:
            listingId,

          group_url:
            groupUrl,

          message,

          image_urls:
            imageUrls,
        },

        status:
          "queued",

        scheduled_at:
          scheduledTimestamp,
      })
    );

    const {
      data: createdJobs,
      error: jobsError,
    } = await supabase
      .from("desktop_jobs")
      .insert(jobs)
      .select(
        "id, worker_id, job_type, payload, status, scheduled_at, created_at"
      );

    if (jobsError) {
      console.error(
        "Desktop jobs creation error:",
        jobsError
      );

      return NextResponse.json(
        {
          success: false,
          error:
            "Failed to create Facebook Group posting jobs.",
          details:
            jobsError.message,
        },
        { status: 500 }
      );
    }

    /*
    |--------------------------------------------------------------------------
    | SUCCESS
    |--------------------------------------------------------------------------
    */

    console.log(
      `Created ${createdJobs?.length ?? 0} Facebook Group jobs.`
    );

    return NextResponse.json({
      success: true,

      jobCount:
        createdJobs?.length ?? 0,

      workerId:
        worker.id,

      workerName:
        worker.worker_name,

      status:
        "queued",

      scheduledAt:
        scheduledTimestamp,

      listingId,

      groupCount:
        groupUrls.length,

      message:
        scheduledTimestamp
          ? "Facebook Group posting jobs scheduled successfully."
          : "Facebook Group posting jobs queued successfully.",
    });
  } catch (error) {
    console.error(
      "Facebook Group job API error:",
      error
    );

    return NextResponse.json(
      {
        success: false,
        error:
          "Unexpected error while creating Facebook Group posting jobs.",
      },
      { status: 500 }
    );
  }
}