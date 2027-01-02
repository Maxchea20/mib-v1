import { workerNameFor } from "./workerRoles";
import { statusKind } from "./workerQueue";

/*
|--------------------------------------------------------------------------
| WORK CALENDAR (pure helpers, unit-tested)
|--------------------------------------------------------------------------
|
| Turns the worker jobs of one month into "batches" for the calendar on the Marketing page:
| one listing sent to 80 groups at 6:30 PM is 80 jobs in the database but ONE line on the calendar.
| All dates and times are Malaysian (UTC+8), whatever the computer or phone is set to.
|
*/

export type WorkJob = {
  id: string;
  worker_id: string | null;
  job_type: string | null;
  status: string | null;
  scheduled_at: string | null;
  created_at: string | null;
  listing_id: number | string | null;
};

export type WorkBatch = {
  key: string;
  worker: string;
  jobType: string;
  listingId: number | null;
  /** When it is set to run (or, for work sent straight away, when it was sent). */
  at: number;
  total: number;
  done: number;
  failed: number;
  running: number;
  waiting: number;
};

const SHIFT = 8 * 3_600_000;
const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-12-30", in Malaysia. */
export const dayKey = (t: number): string => new Date(t + SHIFT).toISOString().slice(0, 10);

/** "6:30 PM", in Malaysia. */
export function timeText(t: number): string {
  const d = new Date(t + SHIFT);
  const h = d.getUTCHours();
  return `${h % 12 || 12}:${pad(d.getUTCMinutes())} ${h < 12 ? "AM" : "PM"}`;
}

export type Month = { year: number; month: number }; // month 0-11

export const monthOf = (t: number): Month => {
  const d = new Date(t + SHIFT);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
};

export const addMonths = ({ year, month }: Month, n: number): Month => {
  const d = new Date(Date.UTC(year, month + n, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
};

/** The first moment of the month, and of the next one, as UTC ISO times. */
export const monthRange = ({ year, month }: Month): { from: string; to: string } => ({
  from: new Date(Date.UTC(year, month, 1) - SHIFT).toISOString(),
  to: new Date(Date.UTC(year, month + 1, 1) - SHIFT).toISOString(),
});

/** The cells of the month, weeks starting on Monday. null = a blank cell before the 1st or after the last day. */
export function monthCells({ year, month }: Month): (string | null)[] {
  const blanks = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cells: (string | null)[] = [
    ...Array<null>(blanks).fill(null),
    ...Array.from({ length: days }, (_, i) => `${year}-${pad(month + 1)}-${pad(i + 1)}`),
  ];
  while (cells.length % 7) cells.push(null);
  return cells;
}

const HIDDEN = new Set(["test_job", "background_test"]);

/** Which worker a job belongs to: the one it was given to, or the one who does that kind of job. */
function workerOf(job: WorkJob, names: Map<string, string>): string {
  const given = names.get(String(job.worker_id ?? ""));
  if (given === "MIB Desktop") return "Woody"; // his old name
  return given || workerNameFor(job.job_type ?? "");
}

/** The month's batches, earliest first. */
export function buildBatches(jobs: WorkJob[], workers: { id: string | number; worker_name: string | null }[]): WorkBatch[] {
  const names = new Map(workers.map((w) => [String(w.id), (w.worker_name ?? "").trim()]));
  const map = new Map<string, WorkBatch>();
  for (const j of jobs) {
    const jobType = j.job_type ?? "";
    if (HIDDEN.has(jobType)) continue;
    const t = Date.parse(j.scheduled_at ?? j.created_at ?? "");
    if (!Number.isFinite(t)) continue;
    const at = Math.floor(t / 60_000) * 60_000;
    const id = Number(j.listing_id);
    const listingId = Number.isSafeInteger(id) && id > 0 ? id : null;
    const worker = workerOf(j, names);
    const key = [worker, jobType, listingId ?? "-", at].join("|");
    let b = map.get(key);
    if (!b) map.set(key, (b = { key, worker, jobType, listingId, at, total: 0, done: 0, failed: 0, running: 0, waiting: 0 }));
    b.total += 1;
    const kind = statusKind(j.status);
    if (kind !== "other") b[kind] += 1;
  }
  return [...map.values()].sort((a, b) => a.at - b.at || a.worker.localeCompare(b.worker) || a.key.localeCompare(b.key));
}

export function byDay(batches: WorkBatch[]): Map<string, WorkBatch[]> {
  const out = new Map<string, WorkBatch[]>();
  for (const b of batches) out.set(dayKey(b.at), [...(out.get(dayKey(b.at)) ?? []), b]);
  return out;
}

const GROUP_POSTS = new Set(["facebook_group_post", "facebook_page_group_post"]);
export const isGroupPost = (b: Pick<WorkBatch, "jobType">): boolean => GROUP_POSTS.has(b.jobType);

/** "80 groups", "1 group", "iProperty", "3 links". */
export function amountText(b: Pick<WorkBatch, "jobType" | "total">): string {
  const many = (word: string) => `${b.total} ${word}${b.total === 1 ? "" : "s"}`;
  if (GROUP_POSTS.has(b.jobType)) return many("group");
  if (b.jobType === "listing_intake") return many("link");
  if (b.jobType === "facebook_delete_post" || b.jobType === "facebook_page_delete_post") return `Remove ${many("post")}`;
  if (b.jobType === "facebook_profile_post") return "My profile";
  if (b.jobType === "facebook_page_post") return "My page";
  if (b.jobType === "iproperty_create_listing") return "iProperty";
  if (b.jobType === "google_business_post") return "Google";
  if (b.jobType === "generate_property_video") return "Video";
  return many("job");
}

/** How far a batch has got: "Waiting", "14 of 71 done", "All done", with any failures. */
export function progressText(b: WorkBatch): string {
  const failed = b.failed > 0 ? `, ${b.failed} failed` : "";
  if (b.done + b.failed === 0) return b.running > 0 ? "Started" : "Waiting";
  if (b.done === b.total) return "All done";
  if (b.done + b.failed === b.total) return b.done === 0 ? "Failed" : `${b.done} done${failed}`;
  return `${b.done} of ${b.total} done${failed}`;
}

/** How many groups are posted to in these batches. */
export const groupTotal = (batches: WorkBatch[]): number => batches.reduce((n, b) => n + (isGroupPost(b) ? b.total : 0), 0);
