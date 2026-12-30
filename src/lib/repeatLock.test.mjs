import test from "node:test";
import assert from "node:assert/strict";
import { lockText, repeatLock } from "./repeatLock.ts";

const NOW = Date.parse("2026-12-30T10:00:00Z");
const DAY = 86_400_000;
const at = (days) => new Date(NOW + days * DAY).toISOString();
const post = (days, by = "profile") => ({ groupUrl: "g", by, at: at(days) });
const job = (days, by = "profile") => ({ groupUrl: "g", by, at: at(0), goesOutAt: at(days), waiting: true });

test("locked for 14 days after the last post, then free", () => {
  assert.equal(repeatLock([post(-13.9)], "profile", NOW)?.until, NOW + 0.1 * DAY);
  assert.equal(repeatLock([post(-14)], "profile", NOW), null);
  assert.equal(repeatLock([], "profile", NOW), null);
});

test("the latest post counts, not the first", () => {
  assert.equal(repeatLock([post(-20), post(-3), post(-10)], "profile", NOW)?.last, NOW - 3 * DAY);
});

test("profile and page each have their own lock", () => {
  assert.equal(repeatLock([post(-1, "profile")], "page", NOW), null);
  assert.ok(repeatLock([post(-1, "page")], "page", NOW));
});

test("a scheduled time is judged by the day it goes out", () => {
  assert.equal(repeatLock([post(-1)], "profile", NOW + 13 * DAY), null);
  assert.ok(repeatLock([post(-1)], "profile", NOW + 12 * DAY));
});

test("waiting jobs lock too, before and after their day", () => {
  assert.ok(repeatLock([job(5)], "profile", NOW));
  assert.ok(repeatLock([job(5)], "profile", NOW + 10 * DAY));
  assert.equal(repeatLock([job(5)], "profile", NOW + 19 * DAY), null);
});

test("bad dates are ignored; the words say when it opens again", () => {
  assert.equal(repeatLock([{ groupUrl: "g", by: "profile", at: null }], "profile", NOW), null);
  assert.match(lockText(repeatLock([post(-1)], "profile", NOW)), /^Locked to avoid spam: your profile last posted this listing on 29 Dec 2026.*again from 12 Jan 2027.*\(14 days\)\.$/);
  assert.match(lockText(repeatLock([job(2, "page")], "page", NOW)), /your page has this listing waiting to go out on 1 Jan 2027/);
});
