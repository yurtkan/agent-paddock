import assert from "node:assert/strict";
import { test } from "node:test";
import { inList, moveHighlight } from "../agent-paddock/mods/agent-paddock/core/selection.js";

const list = [["a", "A"], ["b", "B"], ["c", "C"]];

test("Move the highlight by value and skip removed options", () => {
  assert.equal(moveHighlight(list, "b", "down"), "c");
  assert.equal(moveHighlight(list, "a", "up"), "c");
  assert.equal(moveHighlight(list.slice(1), "b", "down"), "c"); // the first row was removed
  assert.equal(moveHighlight(list, "missing", "down"), "a");
  assert.equal(moveHighlight(list, "missing", "up"), "c");
  assert.equal(moveHighlight([], "a", "down"), undefined);
  assert.equal(moveHighlight(list, "a", "x"), undefined);
  assert.equal(inList(list.slice(1), "a"), false);
});
