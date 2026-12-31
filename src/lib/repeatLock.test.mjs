import test from "node:test";
import assert from "node:assert/strict";
import { dayLimit, GAP_HOURS, LISTINGS_PER_DAY, lockedGroups, MAX_GROUPS } from "./repeatLock.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.parse("2027-01-05T09:00:00+08:00");
const url = (g) => `https://www.facebook.com/groups/${g}`;
const post = (group, days, by = "profile") => ({ groupUrl: url(group), by, at: new Date(NOW + days * DAY).toISOString() });
const job = (group, days, by = "profile") => ({ groupUrl: url(group), by, at: new Date(NOW).toISOString(), goesOutAt: new Date(NOW + days * DAY).toISOString(), waiting: true });
const day = (listingId, hours, by = "profile") => ({ listingId, by, at: NOW + hours * HOUR });

test("the limits Max asked for", () => {
  assert.deepEqual([MAX_GROUPS, LISTINGS_PER_DAY, GAP_HOURS], [30, 3, 4]);
});

test("only the groups that got the listing are locked, for 14 days", () => {
  const locked = lockedGroups([post("a", -13.9), post("b", -14), post("c", -1)], "profile", NOW);
  assert.deepEqual([...locked.keys()].sort(), ["a", "c"]);
  assert.equal(locked.get("c"), NOW + 13 * DAY);
  assert.equal(locked.has("never-posted"), false);
});

test("30 of 150 groups used leaves 120 free", () => {
  const groups = Array.from({ length: 150 }, (_, i) => `g${i}`);
  const locked = lockedGroups(groups.slice(0, 30).map((g) => post(g, -1)), "profile", NOW);
  assert.equal(groups.filter((g) => !locked.has(g)).length, 120);
});

test("the same group in another spelling is still locked, and the latest post counts", () => {
  const rows = [{ ...post("Ipoh", -10), groupUrl: "https://facebook.com/groups/ipoh/?ref=x" }, post("Ipoh", -2)];
  assert.equal(lockedGroups(rows, "profile", NOW).get("ipoh"), NOW + 12 * DAY);
});

test("profile and page are separate", () => {
  assert.equal(lockedGroups([post("a", -1)], "page", NOW).size, 0);
  assert.equal(dayLimit([day(1, 0), day(2, 4), day(3, 8)], "page", 1, NOW), null);
});

test("waiting jobs lock their groups, before and after they go out; bad dates do not", () => {
  assert.ok(lockedGroups([job("a", 5)], "profile", NOW).has("a"));
  assert.equal(lockedGroups([job("a", 5)], "profile", NOW + 19 * DAY).size, 0);
  assert.equal(lockedGroups([{ groupUrl: url("a"), by: "profile", at: null }], "profile", NOW).size, 0);
});

test("a listing goes out once a day, and again the next day", () => {
  assert.match(dayLimit([day(1, 0)], "profile", 1, NOW + 8 * HOUR), /once a day/);
  assert.equal(dayLimit([day(1, 0)], "profile", 1, NOW + DAY), null);
});

test("days are Malaysian days: 11pm and 5am are two different days", () => {
  assert.equal(dayLimit([day(1, 14)], "profile", 1, NOW + 20 * HOUR), null);
});

test("three listings a day, no fourth", () => {
  const two = [day(1, 0), day(2, 4)];
  assert.equal(dayLimit(two, "profile", 3, NOW + 8 * HOUR), null);
  assert.match(dayLimit([...two, day(3, 8)], "profile", 4, NOW + 12 * HOUR), /limit is 3 a day/);
});

test("four hours between start times, both ways, also over midnight", () => {
  assert.match(dayLimit([day(1, 0)], "profile", 2, NOW + 3.9 * HOUR), /can start from 5 Jan, 1:00\s?pm/i);
  assert.match(dayLimit([day(1, 3)], "profile", 2, NOW), /4 hours/);
  assert.match(dayLimit([day(1, 14)], "profile", 2, NOW + 16 * HOUR), /4 hours/);
});

test("30 group posts of one listing count as one listing, from the first one", () => {
  const batch = Array.from({ length: 30 }, (_, i) => day(1, i * 0.1));
  assert.equal(dayLimit(batch, "profile", 2, NOW + 4 * HOUR), null);
});
