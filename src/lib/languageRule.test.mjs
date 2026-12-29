import test from "node:test";
import assert from "node:assert/strict";
import { blockedText, groupKey, isBlocked, sideOf, sideOwners } from "./languageRule.ts";

const NOW = Date.parse("2026-12-30T04:00:00Z");
const ago = (days) => new Date(NOW - days * 86_400_000).toISOString();
const G = (id) => `https://www.facebook.com/groups/${id}`;
const groups = [
  { group_url: G("cn"), language: "chinese" },
  { group_url: G("en"), language: "english" },
  { group_url: G("my"), language: "malay" },
];
const post = (g, by, days) => ({ groupUrl: G(g), by, at: ago(days) });

test("profile took Chinese: the page may only use English and Malay", () => {
  const o = sideOwners([post("cn", "profile", 2)], groups, NOW);
  assert.equal(isBlocked(o, "page", "chinese"), true);
  assert.equal(isBlocked(o, "page", "english"), false);
  assert.equal(isBlocked(o, "page", "malay"), false);
  assert.equal(isBlocked(o, "profile", "chinese"), false);
});

test("and the other way round; English and Malay are one side", () => {
  const o = sideOwners([post("my", "page", 1)], groups, NOW);
  assert.equal(isBlocked(o, "profile", "english"), true);
  assert.equal(isBlocked(o, "profile", "malay"), true);
  assert.equal(isBlocked(o, "profile", "chinese"), false);
});

test("whoever posted first keeps the side", () => {
  const o = sideOwners([post("cn", "page", 1), post("cn", "profile", 5)], groups, NOW);
  assert.equal(isBlocked(o, "page", "chinese"), true);
  assert.equal(isBlocked(o, "profile", "chinese"), false);
});

test("the rule ends after 30 days; bad dates and unknown groups are ignored", () => {
  assert.deepEqual(sideOwners([post("cn", "profile", 31), { groupUrl: G("cn"), by: "profile", at: null }, post("zz", "profile", 1)], groups, NOW), {});
  assert.equal(isBlocked({}, "page", "chinese"), false);
  assert.equal(sideOf("other"), null);
  assert.equal(isBlocked({ chinese: { by: "profile", at: NOW } }, "page", null), false);
});

test("the same group is matched however its link is written", () => {
  assert.equal(groupKey("https://web.facebook.com/groups/CN/?ref=share"), "cn");
  assert.equal(isBlocked(sideOwners([{ groupUrl: "https://m.facebook.com/groups/cn/", by: "profile", at: ago(1) }], groups, NOW), "page", "chinese"), true);
});

test("plain words for what is closed", () => {
  const o = sideOwners([post("cn", "profile", 2)], groups, NOW);
  assert.match(blockedText(o, "page"), /^Your profile already posted this listing to Chinese groups.*your page cannot/);
  assert.equal(blockedText(o, "profile"), "");
});
