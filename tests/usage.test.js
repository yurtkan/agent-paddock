import assert from "node:assert/strict";
import test from "node:test";
import { completedTaskDays } from "../agent-paddock/mods/agent-paddock/core/usage.js";

const dateValue = (day, hours = 0) => +new Date(2026, 2, day, hours);
const task = (completedAt, tool, extra = {}) => ({
  task: { stage: "done", completedAt, changedAt: dateValue(10), writer: tool ? { tool } : null, ...extra },
});

test("Group completions into seven local calendar days at midnight", () => {
  const now = dateValue(10, 12);
  const days = completedTaskDays([
    task(dateValue(4) - 1, "claude"),
    task(dateValue(4), "claude"),
    task(dateValue(9) - 1, "codex"),
    task(dateValue(9), "agy"),
    task(undefined, "codex", { changedAt: dateValue(10) - 1 }),
    task(dateValue(10), null),
    task(now, "codex"),
    task(now + 1, "agy"),
    task(now, "claude", { stage: "plan" }),
  ], now);
  assert.deepEqual(days.map((g) => g.time), [4, 5, 6, 7, 8, 9, 10].map((day) => dateValue(day)));
  assert.deepEqual(days.map((g) => g.total), [1, 0, 0, 0, 1, 2, 2]);
  assert.deepEqual(days[0].counts, { claude: 1, codex: 0, agy: 0 });
  assert.deepEqual(days[5].counts, { claude: 0, codex: 1, agy: 1 });
  assert.deepEqual(days[6].counts, { claude: 0, codex: 1, agy: 0 });
  assert.equal(days[6].other, 1);
});

test("Local calendar days stay in order across month boundaries", () => {
  const now = dateValue(2, 12);
  const previousMonth = +new Date(2026, 1, 28, 23, 59);
  const days = completedTaskDays([task(previousMonth, "claude"), task(dateValue(1), "agy")], now);
  assert.deepEqual(days.map((g) => new Date(g.time).getDate()), [24, 25, 26, 27, 28, 1, 2]);
  assert.deepEqual(days.map((g) => g.total), [0, 0, 0, 0, 1, 1, 0]);
});
