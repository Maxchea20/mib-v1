import test from "node:test";
import assert from "node:assert/strict";
import { bestGroups, usualViews } from "./bestGroups.ts";

const score = (group_id, typical_views, posts = 5, posted_as = "profile") => ({ group_id, posted_as, posts, typical_views });

test("most views first, never more than the limit", () => {
  const views = usualViews([score("a", 40), score("b", 1200), score("c", 300)], "profile");
  assert.deepEqual(bestGroups(["a", "b", "c"], views, 2), ["b", "c"]);
});
test("only the groups offered are picked (locked, blocked or filtered ones are not offered)", () => {
  const views = usualViews([score("a", 40), score("b", 1200)], "profile");
  assert.deepEqual(bestGroups(["a", "a", "unknown"], views, 30), ["a"]);
});
test("too few posts, or posts nobody sees, are left out", () => {
  const views = usualViews([score("few", 900, 2), score("hidden", 1), score("ok", 3)], "profile");
  assert.deepEqual(bestGroups(["few", "hidden", "ok"], views, 30), ["ok"]);
});
test("the profile and the page have their own numbers", () => {
  const scores = [score("a", 500), score("a", 20, 4, "page")];
  assert.equal(usualViews(scores, "profile").get("a"), 500);
  assert.equal(usualViews(scores, "page").get("a"), 20);
  assert.equal(usualViews([score("a", 500)], "page").size, 0);
});
