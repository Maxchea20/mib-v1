import test from "node:test";
import assert from "node:assert/strict";
import { applyList, cleanListName, languageMatches, languageLabel } from "./groupLists.ts";

test("applyList keeps only active groups, once each, and counts the skipped", () => {
  const r = applyList({ group_ids: ["a", "b", "b", "c"] }, ["a", "c", "d"]);
  assert.deepEqual(r.ids, ["a", "c"]);
  assert.equal(r.skipped, 2);
});
test("applyList handles an empty list", () => {
  assert.deepEqual(applyList({ group_ids: [] }, ["a"]), { ids: [], skipped: 0 });
});
test("cleanListName trims, removes markup and limits length", () => {
  assert.equal(cleanListName("  Ipoh <b>Chinese</b>  "), "Ipoh b Chinese /b");
  assert.equal(cleanListName(5), "");
  assert.equal(Array.from(cleanListName("x".repeat(100))).length, 60);
});
test("language filter: exact match, and old non_chinese rows match Malay and English", () => {
  assert.equal(languageMatches("all", "malay"), true);
  assert.equal(languageMatches("malay", "malay"), true);
  assert.equal(languageMatches("malay", "english"), false);
  assert.equal(languageMatches("chinese", "non_chinese"), false);
  assert.equal(languageMatches("english", "non_chinese"), true);
});
test("language labels", () => {
  assert.equal(languageLabel("malay"), "Malay");
  assert.equal(languageLabel("zzz"), "Other");
});
