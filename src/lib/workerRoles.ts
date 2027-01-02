/*
|--------------------------------------------------------------------------
| NAMED WORKERS (pure, unit-tested)
|--------------------------------------------------------------------------
|
| Each MIB Desktop worker has a name and only its own kind of jobs:
|
|   Woody   the posting worker: Facebook groups AS THE PROFILE and the profile itself, Google Business, property videos
|   Patty   the page worker: Facebook groups AS THE PAGE and the page itself, and nothing else
|   Becky   the intake worker: reads Facebook links from co-broke agents into draft listings, and posts to iProperty
|
| A job is only ever sent to the worker that handles its type. A worker with any other name
| (an older copy of the worker called "MIB Desktop", say) is treated like Woody.
|
| This file is mirrored in the worker (mib-desktop/worker/identity.mjs). Keep both in step.
|
*/

export const POSTING_WORKER = "Woody";
export const INTAKE_WORKER = "Becky";
export const INTAKE_JOB_TYPE = "listing_intake";
export const IPROPERTY_JOB = "iproperty_create_listing";
/** Everything Becky does. */
export const BECKY_JOB_TYPES: string[] = [INTAKE_JOB_TYPE, IPROPERTY_JOB];
export const PAGE_WORKER = "Patty";
export const PAGE_POST_JOB = "facebook_page_group_post";
export const PAGE_DELETE_JOB = "facebook_page_delete_post";
/** A post on the page's own wall (Patty) and on the profile's own wall (Woody), not in a group. */
export const PAGE_WALL_JOB = "facebook_page_post";
export const PROFILE_WALL_JOB = "facebook_profile_post";
export const PAGE_JOB_TYPES: string[] = [PAGE_POST_JOB, PAGE_DELETE_JOB, PAGE_WALL_JOB];

/** The names Woody's row can have in the database (an older copy registered as "MIB Desktop"). Look him up by these, never by "anyone but Becky". */
export const POSTING_WORKER_NAMES = [POSTING_WORKER, "MIB Desktop"];

/** Who a Facebook group post goes out as. Anything unclear means the profile, as it always was. */
export type PostAs = "profile" | "page";
export const postAsFrom = (value: unknown): PostAs => (value === "page" ? "page" : "profile");

/** The worker that must handle this kind of job. */
export const workerNameFor = (jobType: string): string =>
  BECKY_JOB_TYPES.includes(jobType) ? INTAKE_WORKER : PAGE_JOB_TYPES.includes(jobType) ? PAGE_WORKER : POSTING_WORKER;

/** Can the worker with this name run this kind of job? */
export function workerCanRun(workerName: string | null | undefined, jobType: string): boolean {
  const name = (workerName ?? "").trim().toLowerCase();
  const owner = workerNameFor(jobType);
  if (name === INTAKE_WORKER.toLowerCase()) return owner === INTAKE_WORKER;
  if (name === PAGE_WORKER.toLowerCase()) return owner === PAGE_WORKER;
  return owner === POSTING_WORKER;
}
