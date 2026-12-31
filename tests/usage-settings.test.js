import { thresholdSuffix } from "../agent-paddock/mods/agent-paddock/core/language/core-tr.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { fillColor, changeThreshold, visiblePercent, ringPoints, USAGE_DEFAULT, parseUsageSettings }
  from "../agent-paddock/mods/agent-paddock/core/usage-settings.js";
import { TOOLS } from "../agent-paddock/mods/agent-paddock/core/summary.js";
import { quotaState, usageLevel } from "../agent-paddock/mods/agent-paddock/core/duration.js";

const minutes = 60_000;
const now = Date.UTC(2026, 11, 22);
// Reset is soon enough to avoid a pace warning.
const quotaWindow = (percent) => ({ id: "five-hour", percent, windowMinutes: 300, reset: now + 10 * minutes });

test("Missing or invalid usage settings fall back field by field", () => {
  assert.deepEqual(USAGE_DEFAULT.toolList, TOOLS);
  assert.deepEqual(parseUsageSettings(undefined), { ...USAGE_DEFAULT, toolList: ["claude", "codex", "agy"] });
  const a = parseUsageSettings({ show: "remaining", format: "pie", colors: { normal: "#ABCDEF", caution: "red" },
    elapsedLine: true, forecast: "yes", toolList: ["agy", "missing"] });
  assert.equal(a.show, "remaining");
  assert.equal(a.format, "bar");
  assert.deepEqual(a.colors, { normal: "#abcdef", caution: "#eec27a", critical: "#ff8f7d" });
  assert.equal(a.elapsedLine, true);
  assert.equal(a.forecast, true);
  assert.deepEqual(a.toolList, ["agy"]);
  assert.deepEqual(parseUsageSettings({ toolList: [] }).toolList, []);
});

test("Thresholds use five-point increments and stay at least five points apart", () => {
  const threshold = (k) => { const a = parseUsageSettings(k); return [a.caution, a.critical]; };
  assert.deepEqual(threshold({ caution: 60, critical: 65 }), [60, 65]);
  assert.deepEqual(threshold({ caution: 90, critical: 90 }), [80, 95]);
  assert.deepEqual(threshold({ caution: 62, critical: 101 }), [80, 95]);
  assert.deepEqual(changeThreshold({ caution: 90, critical: 95 }, "caution", 1), { caution: 90, critical: 95 });
  assert.deepEqual(changeThreshold({ caution: 80, critical: 85 }, "critical", -1), { caution: 80, critical: 85 });
  assert.deepEqual(changeThreshold({ caution: 80, critical: 100 }, "critical", 1), { caution: 80, critical: 100 });
  assert.equal(thresholdSuffix(80), "i");
  assert.equal(thresholdSuffix(50), "yi");
});

test("Usage level reflects thresholds, exhaustion, pace and reset", () => {
  const level = (p, setting) => usageLevel(p, now, now, setting);
  assert.equal(level(quotaWindow(80)), "normal");
  assert.equal(level(quotaWindow(81)), "caution");
  assert.equal(level(quotaWindow(96)), "critical");
  assert.equal(level(quotaWindow(99.6), { ...USAGE_DEFAULT, critical: 100 }), "critical");
  assert.equal(level({ ...quotaWindow(96), reset: now }), "normal");
  // Usage of 60% halfway through the window will run out before reset.
  const fast = { ...quotaWindow(60), reset: now + 150 * minutes };
  assert.equal(level(fast), "caution");
  const closed = { ...USAGE_DEFAULT, paceWarning: false };
  assert.equal(level(fast, closed), "normal");
  assert.equal(quotaState(fast, now, now, closed).notice, null);
});

test("Remaining mode flips the number while keeping the level based on usage", () => {
  assert.equal(visiblePercent(81.4, "used"), 81);
  assert.equal(visiblePercent(81.4, "remaining"), 19);
  assert.equal(visiblePercent(null, "remaining"), null);
  const setting = { ...USAGE_DEFAULT, show: "remaining" };
  const state = quotaState(quotaWindow(81), now, now, setting);
  assert.equal(state.level, "caution");
  assert.equal(state.notice, "Warning threshold passed.");
  assert.equal(quotaState(quotaWindow(81), now, now).notice, "Usage passed 80%.");
});

test("Fill color follows the coloring option", () => {
  const color = (coloring, level) => fillColor({ ...USAGE_DEFAULT, coloring }, level, "#theme", "#tool");
  assert.equal(color("state", "normal"), "#theme");
  assert.equal(color("state", "caution"), "#eec27a");
  assert.equal(color("state", "critical"), "#ff8f7d");
  assert.equal(color("tool", "normal"), "#tool");
  assert.equal(color("tool", "caution"), "#eec27a");
  assert.equal(color("tool", "critical"), "#ff8f7d");
  assert.equal(color("single", "critical"), "#theme");
});

test("The ring starts at the top and sweeps the supplied fraction", () => {
  assert.deepEqual(ringPoints(0), []);
  const quarter = ringPoints(25);
  assert.deepEqual(quarter[0].map(Math.round), [50, 10]);
  assert.deepEqual(quarter.at(-1).map(Math.round), [90, 50]);
});
