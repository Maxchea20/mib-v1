import test from "node:test";
import assert from "node:assert/strict";
import "../../site/calculators/register-ts.mjs";
const { TEXT_STYLES, TEXT_ANIMS, HOOK_ROOM, styleOf, animOf, fitHook, typeFrames } = await import("./textStyles.ts");
const { buildFilterGraph, buildTimeline, totalSeconds } = await import("./plan.ts");
const { linesOf } = await import("./textFrames.ts");

test("8 styles and 5 animations; anything unknown is the look used until now", () => {
  assert.equal(TEXT_STYLES.length, 8);
  assert.equal(TEXT_ANIMS.filter((a) => a.id !== "none").length, 5);
  assert.equal(styleOf("<script>").id, "classic");
  assert.equal(animOf(undefined), "none");
  assert.equal(animOf("pop"), "pop");
});

test("the hook keeps its words, fits the room and never splits a price", () => {
  for (const t of ["RM 1,200,000 for a 4-bed semi-detached house in Ipoh?", "Cari rumah teres 4 bilik di Ipoh?", "Sale!", "W".repeat(60), "怡保半独立4房，RM 1,200,000，值得吗？", "怡".repeat(30)]) {
    const { lines, size } = fitHook(t);
    assert.equal(lines.join("").replace(/\s/g, ""), t.replace(/\s/g, ""));
    assert.ok(size >= 14 && size * 1.2 * lines.length <= HOOK_ROOM.h + 1, `${t}: ${size} x ${lines.length}`);
    if (t.includes("RM")) assert.ok(lines.some((l) => l.includes("RM 1,200,000")));
  }
  assert.ok(fitHook("怡保半独立4房，RM 1,200,000，值得吗？").lines.every((l) => !/^[，。！？]/.test(l)));
  assert.deepEqual(fitHook("").lines, [""]);
});

test("without an animation the timeline and the FFmpeg graph are unchanged", () => {
  const o = { length: "auto", facts: true, hook: true };
  assert.deepEqual(buildTimeline(3, [], o), buildTimeline(3, [], { ...o, anim: "none" }));
  const scenes = buildTimeline(1, [], { length: "auto", facts: false, hook: true });
  const inputs = [{ bg: 0, fg: 1, baseW: 1080, top: 2, bottom: 3 }, { bg: 4, fg: null, baseW: 0 }];
  assert.equal(buildFilterGraph(scenes, inputs), buildFilterGraph(scenes, [{ ...inputs[0], text: null }, inputs[1]]));
});

test("each animation lays the words over the hook scene only, and adds under a second", () => {
  for (const { id } of TEXT_ANIMS.slice(1)) {
    const o = { length: "auto", facts: false, hook: true, anim: id };
    const scenes = buildTimeline(1, [], o);
    const text = { anim: id, input: 5, count: 20, halo: 6, top: 1100, w: 1080, h: 480 };
    const g = buildFilterGraph(scenes, [{ bg: 0, fg: 1, baseW: 1080, top: 2, bottom: 3, text }, { bg: 4, fg: null, baseW: 0 }]);
    assert.match(g, /\[o0\].*\[w0\]/s);
    assert.match(g, /\[w0\]fps=24/);
    const extra = totalSeconds(scenes) - totalSeconds(buildTimeline(1, [], { ...o, anim: "none" }));
    assert.ok(extra > 0 && extra < 1, `${id}: ${extra}`);
  }
  assert.ok(typeFrames("x") >= 12 && typeFrames("x".repeat(60)) <= 29);
});

test("word lines are found, and small gaps do not split them", () => {
  const rows = [0, 1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 1].map(Boolean);
  assert.deepEqual(linesOf(rows), [[1, 7], [14, 16]]);
});
