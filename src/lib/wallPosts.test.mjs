import { test } from "node:test";
import assert from "node:assert/strict";
import { wallJob, wallLock } from "./wallPosts.ts";

const NOW = Date.parse("2027-01-20T04:00:00Z");
const DAY = 86_400_000;
const at = (days) => new Date(NOW + days * DAY).toISOString();
const job = (o) => ({ status: "completed", created_at: at(-3), scheduled_at: null, completed_at: at(-3), ...o });

test("Woody posts on the profile, Patty on the page", () => {
  assert.equal(wallJob("profile"), "facebook_profile_post");
  assert.equal(wallJob("page"), "facebook_page_post");
});

test("the same listing waits 14 days on the same wall", () => {
  assert.equal(wallLock([], "page", NOW, NOW), null);
  assert.match(wallLock([job()], "page", NOW, NOW), /your page on 17 Jan.*from 31 Jan/);
  assert.match(wallLock([job()], "profile", NOW, NOW), /your profile/);
  assert.equal(wallLock([job()], "page", NOW + 11 * DAY, NOW), null);
});

test("waiting and running jobs hold the listing; failed and left-over ones do not", () => {
  assert.match(wallLock([job({ status: "queued", completed_at: null, scheduled_at: at(2) })], "page", NOW, NOW), /already waiting.*22 Jan/);
  assert.match(wallLock([job({ status: "processing", completed_at: null, created_at: at(-0.1) })], "page", NOW, NOW), /already waiting/);
  assert.equal(wallLock([job({ status: "processing", completed_at: null })], "page", NOW, NOW), null);
  assert.equal(wallLock([job({ status: "failed" })], "page", NOW, NOW), null);
});
