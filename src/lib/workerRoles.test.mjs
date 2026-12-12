import test from "node:test";
import assert from "node:assert/strict";
import { workerCanRun, workerNameFor, POSTING_WORKER, INTAKE_WORKER } from "./workerRoles.ts";

test("posting jobs go to Woody, intake jobs go to Becky", () => {
  assert.equal(workerNameFor("facebook_group_post"), POSTING_WORKER);
  assert.equal(workerNameFor("iproperty_create_listing"), "Woody");
  assert.equal(workerNameFor("google_business_post"), "Woody");
  assert.equal(workerNameFor("generate_property_video"), "Woody");
  assert.equal(workerNameFor("listing_intake"), INTAKE_WORKER);
});

test("each worker only runs its own jobs", () => {
  assert.equal(workerCanRun("Woody", "facebook_group_post"), true);
  assert.equal(workerCanRun("Woody", "listing_intake"), false);
  assert.equal(workerCanRun("Becky", "listing_intake"), true);
  assert.equal(workerCanRun("becky", "listing_intake"), true);
  assert.equal(workerCanRun("Becky", "facebook_group_post"), false);
  assert.equal(workerCanRun("Becky", "google_business_post"), false);
});

test("an older worker called MIB Desktop is treated like Woody", () => {
  assert.equal(workerCanRun("MIB Desktop", "facebook_group_post"), true);
  assert.equal(workerCanRun("MIB Desktop", "listing_intake"), false);
  assert.equal(workerCanRun(null, "iproperty_create_listing"), true);
});

import { choosePostingWorker } from "./workerRoles.ts";
{
  const NOW = Date.parse("2026-12-12T04:00:00Z");
  const W = (id, name, secAgo) => ({ id, worker_name: name, status: "online", last_seen: new Date(NOW - secAgo * 1000).toISOString() });
  test("posting worker choice: default Woody, pick one, never Becky, offline refused", () => {
    const rows = [W("w", "Woody", 10), W("p", "Pecker", 5), W("b", "Becky", 1)];
    assert.equal(choosePostingWorker(rows, NOW).worker.worker_name, "Woody");           // default beats a fresher Pecker
    assert.equal(choosePostingWorker(rows, NOW, { requestedId: "p" }).worker.worker_name, "Pecker");
    assert.equal(choosePostingWorker(rows, NOW, { requestedId: "b" }).ok, false);       // Becky is not a posting worker
    assert.equal(choosePostingWorker(rows, NOW, { onlyDefault: true }).worker.worker_name, "Woody");
    const woodyOff = [W("w", "Woody", 600), W("p", "Pecker", 5)];
    assert.equal(choosePostingWorker(woodyOff, NOW).worker.worker_name, "Pecker");       // falls back
    assert.equal(choosePostingWorker(woodyOff, NOW, { onlyDefault: true }).ok, false);
    assert.match(choosePostingWorker(woodyOff, NOW, { requestedId: "w" }).error, /Woody is not online/);
    assert.equal(choosePostingWorker([], NOW).status, 503);
  });
}
