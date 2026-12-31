import { test } from "node:test";
import assert from "node:assert/strict";
import { elapsedPercent, forecast } from "../agent-paddock/mods/agent-paddock/core/quota.js";
import { usageResetText, measurementAge, measurementTime, quotaState, limitReached, duration, timeAgo, forecastText, resetText } from "../agent-paddock/mods/agent-paddock/core/duration.js";

const minutes = 60_000;
const now = Date.UTC(2026, 11, 22);

test("Round durations across minute, hour and day boundaries", () => {
  assert.equal(duration(20 * minutes), "20m");
  assert.equal(duration(59.9 * minutes), "1h");
  assert.equal(duration(130 * minutes), "2h 10m");
  assert.equal(duration(28 * 60 * minutes), "1d 4h");
  assert.equal(duration(96 * 60 * minutes), "4d");
  assert.equal(duration(-minutes), "0m");
  assert.equal(duration(null), null);
});

test("Distinguish unknown reset and measurement times", () => {
  assert.equal(resetText(now + 130 * minutes, now), "Resets in 2h 10m.");
  assert.equal(resetText(now, now), "Reset time has passed.");
  assert.equal(resetText(null, now), "Reset time unknown.");
  assert.equal(usageResetText(now + 120 * minutes, now), "resets in 2h 0m");
  assert.equal(usageResetText(now + 1440 * minutes, now), "resets in 1d 0h");
  assert.equal(usageResetText(now, now), "Reset time has passed.");
  assert.equal(timeAgo(now - 3 * minutes, now), "3m ago");
  assert.equal(timeAgo(null, now), null);
});

test("Forecast distinguishes exhaustion, sufficient quota, reached limit and missing data", () => {
  const weekly = { windowMinutes: 10080, reset: now + 4 * 24 * 60 * minutes };
  const phrase = (percent, quotaWindow = weekly) => {
    const data = { ...quotaWindow, percent };
    return forecastText(data, forecast(data, now), now);
  };
  assert.equal(phrase(72), "At this rate it runs out in 1d 4h.");
  assert.equal(phrase(30), "Enough at this rate.");
  assert.equal(phrase(100), "Limit reached, resets in 4d.");
  assert.equal(phrase(99.5, { ...weekly, reset: now + (4 * 24 + 20) * 60 * minutes }),
    "Limit reached, resets in 4d 20h.");
  assert.equal(limitReached(99.49), false);
  assert.equal(phrase(0, { ...weekly, reset: null }), "Not enough data for a forecast.");
});

test("A reset at or before now replaces the stale forecast", () => {
  const quotaWindow = { percent: 90, windowMinutes: 300, reset: now };
  const projection = forecast(quotaWindow, now - 120 * minutes);
  assert.equal(projection.exceeds, true);
  assert.equal(forecastText(quotaWindow, projection, now), "Reset time has passed.");
  assert.equal(forecastText(quotaWindow, projection, now + minutes), "Reset time has passed.");
  assert.equal(forecastText({ ...quotaWindow, percent: 99.5 }, null, now), "Reset time has passed.");
});

test("Forecast uses measurement time and the elapsed marker and remaining time use now", () => {
  const quotaWindow = { percent: 50, windowMinutes: 300, reset: now + 60 * minutes };
  const data = { dataTime: now - 180 * minutes, readAt: now - 2 * minutes };
  const measurement = measurementTime(data, now);
  const projection = forecast(quotaWindow, measurement);
  assert.equal(projection.elapsedPercent, 20);
  assert.equal(elapsedPercent(quotaWindow, now), 80);
  assert.equal(elapsedPercent(quotaWindow, now + 90 * minutes), 100);
  assert.equal(forecastText(quotaWindow, projection, now), "At this rate the limit may be reached. Refresh.");
  assert.equal(resetText(quotaWindow.reset, now), "Resets in 1h.");
  assert.equal(measurementTime({ ...data, dataTime: null }, now), data.readAt);
  assert.equal(measurementTime({ ...data, dataTime: now + minutes }, now), now);
});

test("The measurement age row uses a 60-minute threshold and the tooltip shows every age", () => {
  assert.equal(measurementAge(now - 61 * minutes, now), "measured 1h 1m ago");
  assert.equal(measurementAge(now - 60 * minutes, now), null);
  assert.equal(measurementAge(now - 12 * minutes, now, null), "measured 12m ago");
  assert.equal(measurementAge(null, now), null);
});

test("Pace warnings use measurement time", () => {
  // A 50% reading arrives 40 minutes into a 100-minute window and is shown at minute 80.
  const quotaWindow = { percent: 50, windowMinutes: 100, reset: now + 20 * minutes };
  const state = quotaState(quotaWindow, now - 40 * minutes, now);
  assert.equal(state.warning, true);
  assert.match(state.notice, /^At this rate it runs out in .*\.$|may be reached/);
  assert.equal(quotaState(quotaWindow, now, now).warning, false);
});
