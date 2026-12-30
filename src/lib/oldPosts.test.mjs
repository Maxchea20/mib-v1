import test from "node:test";
import assert from "node:assert/strict";
import { ageDays, isDue, isKept, isPostLink, summarize, sortDue, pickDeletable, firstBatch, readAll, MAX_DELETE_AT_ONCE } from "./oldPosts.ts";

const NOW = Date.parse("2026-12-20T00:00:00Z");
const day = (n) => new Date(NOW - n * 86_400_000).toISOString();
const P = (id, o = {}) => ({ id, listing_id: 1, group_url: "g", post_url: `https://www.facebook.com/groups/1/posts/${id}/`, status: "posted", posted_at: day(15), ...o });

test("only real group post links count", () => {
  assert.ok(isPostLink("https://www.facebook.com/groups/1/posts/22/"));
  assert.ok(isPostLink("https://www.facebook.com/groups/ipoh/permalink/22/"));
  for (const bad of ["https://www.facebook.com/groups/1/", "https://www.facebook.com/me/posts/1", "", null]) assert.equal(isPostLink(bad), false);
});

test("select all takes the first 100, or all of a shorter list", () => {
  const rows = Array.from({ length: 637 }, (_, i) => P(i + 1));
  assert.equal(MAX_DELETE_AT_ONCE, 100);
  assert.deepEqual(firstBatch(rows), rows.slice(0, 100).map((p) => p.id));
  assert.equal(firstBatch(rows.slice(0, 7)).length, 7);
  assert.deepEqual(firstBatch([]), []);
});

test("every post is read, past the 1,000 the database gives at once", async () => {
  const from = (all) => async (a, b) => ({ data: all.slice(a, b + 1), error: null });
  for (const n of [0, 999, 1000, 2750]) {
    const all = Array.from({ length: n }, (_, i) => i);
    assert.deepEqual((await readAll(from(all))).data, all);
  }
  assert.equal((await readAll(async () => ({ data: null, error: "x" }))).error, "x");
});

test("a post is due at 14 days, not before", () => {
  assert.equal(isDue(P(1, { posted_at: day(14) }), NOW), true);
  assert.equal(isDue(P(1, { posted_at: day(13.9) }), NOW), false);
  assert.equal(isDue(P(1, { posted_at: day(40) }), NOW), true);
  assert.equal(ageDays(day(15.5), NOW), 15);
  assert.equal(ageDays("nope", NOW), 0);
});

test("no link, already removed, removing or pending are never due; a failed delete can be retried", () => {
  assert.equal(isDue(P(1, { post_url: null }), NOW), false);
  assert.equal(isDue(P(1, { status: "removed" }), NOW), false);
  assert.equal(isDue(P(1, { status: "removing" }), NOW), false);
  assert.equal(isDue(P(1, { status: "pending" }), NOW), false);
  assert.equal(isDue(P(1, { status: "remove_failed" }), NOW), true);
});

test("summary counts each kind once", () => {
  const s = summarize([P(1), P(2, { posted_at: day(3) }), P(3, { post_url: null }), P(4, { status: "removing" }), P(5, { status: "removed" })], NOW);
  assert.deepEqual(s, { due: 1, notYetDue: 1, noLink: 1, removing: 1, removed: 1, kept: 0 });
});

test("oldest first, and the route only accepts ids that are due", () => {
  const rows = [P(1, { posted_at: day(20) }), P(2, { posted_at: day(30) }), P(3, { posted_at: day(2) }), P(4, { post_url: null })];
  assert.deepEqual(sortDue(rows).map((p) => p.id), [2, 1, 4, 3]);
  assert.deepEqual(pickDeletable(rows, [1, 3, 4, 99, 1], NOW).map((p) => p.id), [1]);
});

test("a post kept for its likes or comments is not offered or sent again", () => {
  const kept = P(1, { error: "Kept: it has 3 likes, so it was not deleted." });
  assert.equal(isKept(kept), true);
  assert.equal(isDue(kept, NOW), false);
  assert.deepEqual(pickDeletable([kept, P(2)], [1, 2], NOW).map((p) => p.id), [2]);
  assert.equal(summarize([kept, P(2)], NOW).kept, 1);
  assert.equal(isKept(P(3, { status: "remove_failed", error: "x" })), false);
});
