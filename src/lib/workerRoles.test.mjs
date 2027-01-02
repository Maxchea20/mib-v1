import test from "node:test";
import assert from "node:assert/strict";
import { workerCanRun, workerNameFor, POSTING_WORKER, INTAKE_WORKER, PAGE_WORKER, PAGE_JOB_TYPES, POSTING_WORKER_NAMES, postAsFrom } from "./workerRoles.ts";

test("posting jobs go to Woody, intake and iProperty jobs go to Becky", () => {
  assert.equal(workerNameFor("facebook_group_post"), POSTING_WORKER);
  assert.equal(workerNameFor("iproperty_create_listing"), "Becky");
  assert.equal(workerNameFor("google_business_post"), "Woody");
  assert.equal(workerNameFor("generate_property_video"), "Woody");
  assert.equal(workerNameFor("listing_intake"), INTAKE_WORKER);
});

test("each worker only runs its own jobs", () => {
  assert.equal(workerCanRun("Woody", "facebook_group_post"), true);
  assert.equal(workerCanRun("Woody", "listing_intake"), false);
  assert.equal(workerCanRun("Becky", "listing_intake"), true);
  assert.equal(workerCanRun("becky", "listing_intake"), true);
  assert.equal(workerCanRun("Becky", "iproperty_create_listing"), true);
  assert.equal(workerCanRun("Woody", "iproperty_create_listing"), false);
  assert.equal(workerCanRun("Becky", "facebook_group_post"), false);
  assert.equal(workerCanRun("Woody", "facebook_profile_post"), true);
  assert.equal(workerCanRun("Patty", "facebook_profile_post"), false);
  assert.equal(workerCanRun("Patty", "facebook_page_post"), true);
  assert.equal(workerCanRun("Becky", "google_business_post"), false);
});

test("an older worker called MIB Desktop is treated like Woody", () => {
  assert.equal(workerCanRun("MIB Desktop", "facebook_group_post"), true);
  assert.equal(workerCanRun("MIB Desktop", "listing_intake"), false);
  assert.equal(workerCanRun(null, "google_business_post"), true);
});

test("page jobs go to Patty, and only to her", () => {
  for (const type of PAGE_JOB_TYPES) {
    assert.equal(workerNameFor(type), PAGE_WORKER);
    assert.equal(workerCanRun("Patty", type), true);
    for (const other of ["Woody", "Becky", "MIB Desktop", null]) assert.equal(workerCanRun(other, type), false);
  }
  for (const type of ["facebook_group_post", "iproperty_create_listing", "listing_intake"]) assert.equal(workerCanRun("Patty", type), false);
  assert.deepEqual(POSTING_WORKER_NAMES, ["Woody", "MIB Desktop"]);
});

test("a post goes out as the page only when that was clearly chosen", () => {
  assert.equal(postAsFrom("page"), "page");
  for (const v of [undefined, null, "", "Page", true, "profile"]) assert.equal(postAsFrom(v), "profile");
});
