const durations = { "five-hour": 300, weekly: 10080 };

function makeWindow(id, percent, reset, now) {
  if (!Number.isFinite(percent)) return null;
  reset = Number.isFinite(reset) ? reset : null;
  const elapsedNow = reset !== null && reset <= now;
  return {
    id,
    percent: elapsedNow ? 0 : Math.max(0, Math.min(100, percent)),
    windowMinutes: durations[id],
    reset: elapsedNow ? null : reset,
  };
}

function secondsToMs(seconds) {
  return Number.isFinite(seconds) ? seconds * 1000 : null;
}

export function quotaResult(id, state, message = null, dataTime = null, windows = []) {
  const name = { codex: "Codex", agy: "Antigravity", claude: "Claude" }[id];
  return { id, name, state, message, dataTime, windows };
}

function parseResult(id, dataTime, windows) {
  const matches = Object.keys(durations).map((key) => windows[key]).filter(Boolean);
  return matches.length
    ? quotaResult(id, "ok", null, Number.isFinite(dataTime) ? dataTime : null, matches)
    : quotaResult(id, "no-data");
}

export function parseCodex(rateLimits, dataTime, now) {
  if (Object.hasOwn(rateLimits ?? {}, "limit_id") && rateLimits.limit_id !== "codex") {
    return quotaResult("codex", "no-data");
  }
  const windows = {};
  for (const data of [rateLimits?.primary, rateLimits?.secondary]) {
    const id = Object.keys(durations).find((key) => durations[key] === data?.window_minutes);
    if (!id) continue;
    const quotaWindow = makeWindow(id, data.used_percent, secondsToMs(data.resets_at), now);
    if (quotaWindow) windows[id] = quotaWindow;
  }
  return parseResult("codex", dataTime, windows);
}

export function parseAgy(json, now) {
  const windows = {};
  const groups = json?.command?.data?.groups;
  for (const group of Array.isArray(groups) ? groups : []) {
    const buckets = group?.buckets;
    for (const bucket of Array.isArray(buckets) ? buckets : []) {
      const id = bucket?.window === "weekly" ? "weekly" : bucket?.window === "five_hour" ? "five-hour" : null;
      if (!id || !Number.isFinite(bucket.remaining_fraction)) continue;
      const percent = (1 - Math.max(0, Math.min(1, bucket.remaining_fraction))) * 100;
      const reset = typeof bucket.reset_time === "string" ? Date.parse(bucket.reset_time) : null;
      const quotaWindow = makeWindow(id, percent, reset, now);
      if (!windows[id] || quotaWindow.percent > windows[id].percent) windows[id] = quotaWindow;
    }
  }
  return parseResult("agy", now, windows);
}

export function parseClaude(json, now) {
  const windows = {};
  for (const [id, space] of [["five-hour", "five_hour"], ["weekly", "seven_day"]]) {
    const data = json?.rate_limits?.[space];
    windows[id] = makeWindow(id, data?.used_percentage, secondsToMs(data?.resets_at), now);
  }
  return parseResult("claude", json?.dataTime, windows);
}

export function elapsedPercent(quotaWindow, time) {
  const reset = quotaWindow?.reset;
  const duration = quotaWindow?.windowMinutes * 60_000;
  if (!Number.isFinite(reset) || !Number.isFinite(time) || !(duration > 0)) return null;
  return Math.min(100, Math.max(0, (time - (reset - duration)) / duration * 100));
}

export function forecast(quotaWindow, now) {
  const result = { elapsedPercent: null, forecastPercent: null, completionTime: null, exceeds: false };
  if (quotaWindow?.reset <= now) return result;
  result.elapsedPercent = elapsedPercent(quotaWindow, now);
  if (result.elapsedPercent < 5 || !Number.isFinite(quotaWindow.percent)) return result;

  result.forecastPercent = quotaWindow.percent / result.elapsedPercent * 100;
  result.exceeds = result.forecastPercent > 100;
  if (result.exceeds) {
    const start = quotaWindow.reset - quotaWindow.windowMinutes * 60_000;
    result.completionTime = Math.round(start + (now - start) * (100 / quotaWindow.percent));
  }
  return result;
}

export function addQuotaHistory(pastEntries, result) {
  if (pastEntries.length && result.readAt - pastEntries.at(-1).readAt < 30 * 60_000) return pastEntries;
  const next = [];
  for (const tool of result.toolList) {
    if (tool.state !== "ok") continue;
    const weekly = tool.windows.find((p) => p.id === "weekly");
    if (!weekly || !Number.isFinite(weekly.reset)) continue;
    const dataTime = tool.dataTime ?? null;
    if ([...pastEntries, ...next].some((p) => p.id === tool.id && p.reset === weekly.reset &&
        (Object.hasOwn(p, "dataTime") ? p.dataTime : p.time) === dataTime)) continue;
    next.push({
      id: tool.id, readAt: result.readAt, dataTime, time: dataTime ?? result.readAt,
      reset: weekly.reset, percent: weekly.percent,
    });
  }
  if (!next.length) return pastEntries;
  const counts = new Map();
  return [...pastEntries, ...next].reverse().filter((p) => {
    const number = (counts.get(p.id) ?? 0) + 1;
    counts.set(p.id, number);
    return number <= 400;
  }).reverse();
}

export function weeklyPoints(pastEntries, toolId, weekly, currentTime) {
  const start = weekly.reset - weekly.windowMinutes * 60_000;
  const points = new Map();
  for (const point of pastEntries) {
    if (point.id === toolId && Math.abs(point.reset - weekly.reset) <= 5 * 60_000 &&
        point.time >= start && point.time < currentTime) {
      points.set(point.time, point.percent);
    }
  }
  if (currentTime >= start && currentTime < weekly.reset) points.set(currentTime, weekly.percent);
  return [...points].sort(([a], [b]) => a - b);
}
