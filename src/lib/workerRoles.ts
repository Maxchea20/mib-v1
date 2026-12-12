/*
|--------------------------------------------------------------------------
| NAMED WORKERS (pure, unit-tested)
|--------------------------------------------------------------------------
|
| Each MIB Desktop worker has a name and only its own kind of jobs:
|
|   Woody   the posting worker: Facebook groups, iProperty, Google Business, property videos
|   Becky   the intake worker: reads Facebook links from co-broke agents into draft listings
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

/** The worker that must handle this kind of job. */
export const workerNameFor = (jobType: string): string => (jobType === INTAKE_JOB_TYPE ? INTAKE_WORKER : POSTING_WORKER);

/** Can the worker with this name run this kind of job? */
export function workerCanRun(workerName: string | null | undefined, jobType: string): boolean {
  const intake = jobType === INTAKE_JOB_TYPE;
  return (workerName ?? "").trim().toLowerCase() === INTAKE_WORKER.toLowerCase() ? intake : !intake;
}

/*
|--------------------------------------------------------------------------
| CHOOSING A POSTING WORKER (pure, unit-tested)
|--------------------------------------------------------------------------
|
| More than one worker can post (Woody, and a second Facebook account such as Pecker).
| A job goes to the worker you picked, if it is online. With no pick it goes to Woody,
| or, if Woody is offline, to the most recently seen posting worker.
| iProperty and Google Business only ever use Woody's logins, so they pass `onlyDefault`.
|
*/

export type PostingWorkerRow = { id: string | number; worker_name: string | null; status?: string | null; last_seen?: string | null };

const HEARTBEAT_LIMIT_MS = 90_000;
const isOnline = (w: PostingWorkerRow, now: number): boolean => {
  const seen = w.last_seen ? Date.parse(w.last_seen) : NaN;
  if (Number.isFinite(seen)) return now - seen <= HEARTBEAT_LIMIT_MS;
  return (w.status ?? "").toLowerCase() === "online"; // no heartbeat time: trust the status text
};
const sameName = (a: string | null | undefined, b: string) => (a ?? "").trim().toLowerCase() === b.toLowerCase();

export type PostingChoice =
  | { ok: true; worker: PostingWorkerRow }
  | { ok: false; status: number; error: string };

export function choosePostingWorker(
  rows: PostingWorkerRow[],
  now: number,
  opts: { requestedId?: string | number | null; onlyDefault?: boolean } = {}
): PostingChoice {
  const posting = rows.filter((w) => !sameName(w.worker_name, INTAKE_WORKER));
  const online = posting.filter((w) => isOnline(w, now));
  const sorted = [...online].sort((a, b) => (Date.parse(b.last_seen ?? "") || 0) - (Date.parse(a.last_seen ?? "") || 0));
  const woody = sorted.find((w) => sameName(w.worker_name, POSTING_WORKER));

  if (opts.onlyDefault) {
    return woody ? { ok: true, worker: woody } : { ok: false, status: 503, error: `${POSTING_WORKER} (the posting worker) is not online.` };
  }

  if (opts.requestedId !== undefined && opts.requestedId !== null && String(opts.requestedId) !== "") {
    const wanted = posting.find((w) => String(w.id) === String(opts.requestedId));
    if (!wanted) return { ok: false, status: 400, error: "That worker is not a posting worker." };
    if (!isOnline(wanted, now)) return { ok: false, status: 503, error: `${wanted.worker_name ?? "That worker"} is not online.` };
    return { ok: true, worker: wanted };
  }

  const pick = woody ?? sorted[0];
  return pick ? { ok: true, worker: pick } : { ok: false, status: 503, error: `${POSTING_WORKER} (the posting worker) is not online.` };
}
