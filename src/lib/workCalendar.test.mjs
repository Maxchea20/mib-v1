import test from "node:test";
import assert from "node:assert/strict";
import { addMonths, amountText, buildBatches, byDay, dayKey, groupTotal, monthCells, monthOf, monthRange, progressText, timeText } from "./workCalendar.ts";

const workers = [{ id: "w", worker_name: "Woody" }, { id: "p", worker_name: "Patty" }, { id: "o", worker_name: "MIB Desktop" }];
let n = 0;
const job = (o) => ({ id: String(n++), worker_id: "w", job_type: "facebook_group_post", status: "queued", scheduled_at: "2026-12-30T10:30:00+00:00", created_at: "2026-12-30T06:17:39+00:00", listing_id: 95, ...o });

test("80 jobs for one listing at one time are one line with 80 groups", () => {
  const jobs = Array.from({ length: 80 }, () => job({ worker_id: "p", job_type: "facebook_page_group_post" }));
  const [b, ...rest] = buildBatches(jobs, workers);
  assert.equal(rest.length, 0);
  assert.deepEqual([b.worker, b.listingId, b.total, b.waiting], ["Patty", 95, 80, 80]);
  assert.equal(amountText(b), "80 groups");
  assert.equal(timeText(b.at), "6:30 PM");
  assert.equal(progressText(b), "Waiting");
});

test("another listing, worker or time is its own line, earliest first", () => {
  const list = buildBatches([job({ scheduled_at: "2026-12-30T11:00:00Z" }), job({}), job({ listing_id: 7 }), job({ worker_id: "p", job_type: "facebook_page_group_post" })], workers);
  assert.equal(list.length, 4);
  assert.equal(timeText(list[3].at), "7:00 PM");
  assert.equal(groupTotal(list), 4);
});

test("the day is the Malaysian day", () => {
  assert.equal(dayKey(Date.parse("2026-12-30T15:59:00Z")), "2026-12-30");
  assert.equal(dayKey(Date.parse("2026-12-30T16:00:00Z")), "2026-12-31");
  assert.equal(timeText(Date.parse("2026-12-30T16:05:00Z")), "12:05 AM");
  assert.equal(timeText(Date.parse("2026-12-30T04:00:00Z")), "12:00 PM");
  assert.deepEqual(monthOf(Date.parse("2026-12-31T16:00:00Z")), { year: 2027, month: 0 });
  assert.deepEqual([...byDay(buildBatches([job({ scheduled_at: "2026-12-30T17:00:00Z" })], workers)).keys()], ["2026-12-31"]);
});

test("the month: range, blanks before the 1st, whole weeks", () => {
  assert.deepEqual(monthRange({ year: 2026, month: 11 }), { from: "2026-11-30T16:00:00.000Z", to: "2026-12-31T16:00:00.000Z" });
  const dec = monthCells({ year: 2026, month: 11 }); // 1 December 2026 is a Tuesday
  assert.equal(dec[0], null);
  assert.equal(dec[1], "2026-12-01");
  assert.equal(dec.length % 7, 0);
  assert.equal(dec.filter(Boolean).length, 31);
  assert.equal(monthCells({ year: 2028, month: 1 }).filter(Boolean).length, 29);
  assert.deepEqual(addMonths({ year: 2026, month: 11 }, 1), { year: 2027, month: 0 });
  assert.deepEqual(addMonths({ year: 2027, month: 0 }, -1), { year: 2026, month: 11 });
});

test("work sent straight away shows at the time it was sent; test jobs and broken dates are left out", () => {
  const [b] = buildBatches([job({ job_type: "iproperty_create_listing", scheduled_at: null, worker_id: null })], workers);
  assert.deepEqual([b.worker, timeText(b.at), amountText(b)], ["Becky", "2:17 PM", "iProperty"]);
  assert.equal(buildBatches([job({ job_type: "test_job" }), job({ scheduled_at: null, created_at: null })], workers).length, 0);
  assert.equal(buildBatches([job({ worker_id: "o" })], workers)[0].worker, "Woody");
});

test("amounts and progress in plain words", () => {
  assert.equal(amountText({ jobType: "facebook_group_post", total: 1 }), "1 group");
  assert.equal(amountText({ jobType: "listing_intake", total: 3 }), "3 links");
  assert.equal(amountText({ jobType: "facebook_profile_post", total: 1 }), "My profile");
  assert.equal(amountText({ jobType: "facebook_page_post", total: 1 }), "My page");
  assert.equal(amountText({ jobType: "facebook_delete_post", total: 2 }), "Remove 2 posts");
  const p = (o) => progressText({ total: 71, done: 0, failed: 0, running: 0, waiting: 0, ...o });
  assert.equal(p({ running: 1 }), "Started");
  assert.equal(p({ done: 14, failed: 1 }), "14 of 71 done, 1 failed");
  assert.equal(p({ done: 71 }), "All done");
  assert.equal(p({ done: 70, failed: 1 }), "70 done, 1 failed");
  assert.equal(p({ failed: 71 }), "Failed");
});
