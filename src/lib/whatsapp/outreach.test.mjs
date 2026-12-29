import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  normalizePhone, parseContacts, clampBatch, templatePayload, withinReplyWindow, isStop,
  nextStatus, parseWebhook, validSignature,
} from "./outreach.ts";

test("Malaysian numbers get the country code", () => {
  for (const raw of ["016-521 0993", "60165210993", "+60 16 521 0993", "165210993", "0060165210993"]) {
    assert.equal(normalizePhone(raw), "60165210993", raw);
  }
  assert.equal(normalizePhone("+65 9123 4567"), "6591234567");
  assert.equal(normalizePhone("12345"), null);
});

test("a pasted list: any order, duplicates dropped, bad lines reported", () => {
  const list = parseContacts("Name,Phone\nTan Ah Kow, 012-345 6789\n0198765432\tMr. Lee\nAgain,+60123456789\nno number here\n\n");
  assert.deepEqual(list.contacts, [
    { name: "Tan Ah Kow", phone: "60123456789" },
    { name: "Mr. Lee", phone: "60198765432" },
  ]);
  assert.equal(list.duplicates, 1);
  assert.deepEqual(list.rejected, ["no number here"]);
});

test("a batch is always 5 to 10", () => {
  assert.equal(clampBatch(1), 5);
  assert.equal(clampBatch("7"), 7);
  assert.equal(clampBatch(500), 10);
  assert.equal(clampBatch(undefined), 5);
});

test("template message fills the name, or sends none", () => {
  assert.equal(templatePayload("60123", "intro", "en", "Lee").template.components[0].parameters[0].text, "Lee");
  assert.equal(templatePayload("60123", "intro", "en", "").template.components[0].parameters[0].text, "there");
  assert.equal("components" in templatePayload("60123", "intro", "en", null).template, false);
});

test("free text only within 24 hours of their last message", () => {
  const now = Date.parse("2026-12-29T12:00:00Z");
  assert.equal(withinReplyWindow("2026-12-29T00:00:00Z", now), true);
  assert.equal(withinReplyWindow("2026-12-28T11:59:00Z", now), false);
  assert.equal(withinReplyWindow(null, now), false);
});

test("STOP is recognised only as a whole message", () => {
  assert.equal(isStop(" Stop. "), true);
  assert.equal(isStop("berhenti"), true);
  assert.equal(isStop("can I stop by tomorrow?"), false);
});

test("status only moves forward", () => {
  assert.equal(nextStatus("sent", "read"), "read");
  assert.equal(nextStatus("read", "delivered"), "read");
  assert.equal(nextStatus("replied", "read"), "replied");
  assert.equal(nextStatus("sent", "failed"), "failed");
  assert.equal(nextStatus("replied", "failed"), "replied");
  assert.equal(nextStatus("stopped", "delivered"), "stopped");
});

test("webhook: replies and delivery reports, only for our number", () => {
  const payload = { entry: [{ changes: [{ value: {
    metadata: { phone_number_id: "111" },
    contacts: [{ wa_id: "60123", profile: { name: "Lee" } }],
    messages: [{ from: "60123", id: "m1", type: "text", text: { body: "How much?" } }],
    statuses: [{ id: "m0", status: "delivered" }],
  } }] }] };
  const ours = parseWebhook(payload, "111");
  assert.deepEqual(ours.incoming, [{ from: "60123", name: "Lee", body: "How much?", id: "m1" }]);
  assert.deepEqual(ours.reports, [{ id: "m0", status: "delivered", error: null }]);
  assert.deepEqual(parseWebhook(payload, "222"), { incoming: [], reports: [] });
});

test("webhook signature must match", () => {
  const body = '{"a":1}';
  const good = "sha256=" + createHmac("sha256", "secret").update(body).digest("hex");
  assert.equal(validSignature(body, good, "secret"), true);
  assert.equal(validSignature(body + " ", good, "secret"), false);
  assert.equal(validSignature(body, null, "secret"), false);
  assert.equal(validSignature(body, good, ""), false);
});
