import test from "node:test";
import assert from "node:assert/strict";
import { googlePosted } from "./googlePosted.ts";

const NOW = Date.parse("2026-12-31T16:00:00+08:00");
const job = (listing_id, status, extra = {}, dry_run = false) => ({ payload: { listing_id, dry_run }, status, created_at: "2026-12-31T06:00:00Z", completed_at: "2026-12-31T06:05:00Z", ...extra });

test("finished posts are on Google; test runs and failed posts are not", () => {
  const found = googlePosted([job(1, "completed"), job(2, "completed", {}, true), job(3, "failed"), job("4", "completed")], NOW);
  assert.deepEqual([...found.keys()], [1, 4]);
  assert.equal(found.get(1).state, "posted");
});

test("waiting jobs hold the listing, a job cut off over a day ago does not", () => {
  const found = googlePosted([job(1, "queued"), job(2, "processing"), job(3, "processing", { created_at: "2026-12-29T06:00:00Z" })], NOW);
  assert.deepEqual([found.get(1).state, found.get(2).state, found.has(3)], ["waiting", "waiting", false]);
});

test("posted wins over waiting, the latest date is kept, bad rows are ignored", () => {
  const found = googlePosted([job(1, "queued"), job(1, "completed", { completed_at: "2026-10-12T00:00:00Z" }), job(1, "completed"), { payload: null, status: "completed", created_at: null, completed_at: null }], NOW);
  assert.deepEqual([...found], [[1, { state: "posted", at: "2026-12-31T06:05:00Z" }]]);
});
