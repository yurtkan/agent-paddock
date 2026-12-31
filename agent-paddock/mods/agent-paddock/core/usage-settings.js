// Use defaults for missing or invalid usage settings.
import { isColorValid } from "./themes.js";

// Keep this default independent of summary.js to avoid an import cycle.
const TOOLS = ["claude", "codex", "agy"];

/** A null normal color follows the theme accent. Thresholds always use percent consumed. */
export const USAGE_DEFAULT = Object.freeze({
  show: "used", format: "bar", coloring: "state",
  colors: Object.freeze({ normal: null, caution: "#eec27a", critical: "#ff8f7d" }),
  caution: 80, critical: 95,
  paceWarning: true, elapsedLine: false, forecast: true, reset: true,
  toolList: Object.freeze([...TOOLS]),
});

export const THRESHOLD_STEP = 5;
const option = (value, options, defaultValue) => (options.includes(value) ? value : defaultValue);
const parseColor = (value, defaultValue) => (isColorValid(value) ? value.toLowerCase() : defaultValue);
const isThresholdValid = (value) => Number.isInteger(value) && value % THRESHOLD_STEP === 0 && value >= 5 && value <= 100;

export function parseUsageSettings(record) {
  const v = USAGE_DEFAULT;
  const k = record && typeof record === "object" ? record : {};
  let caution = isThresholdValid(k.caution) ? k.caution : v.caution;
  let critical = isThresholdValid(k.critical) ? k.critical : v.critical;
  if (critical - caution < THRESHOLD_STEP) ({ caution, critical } = v);
  const enabled = (space) => (typeof k[space] === "boolean" ? k[space] : v[space]);
  return {
    show: option(k.show, ["used", "remaining"], v.show),
    format: option(k.format, ["bar", "ring", "number"], v.format),
    coloring: option(k.coloring, ["state", "tool", "single"], v.coloring),
    colors: {
      normal: parseColor(k.colors?.normal, v.colors.normal),
      caution: parseColor(k.colors?.caution, v.colors.caution),
      critical: parseColor(k.colors?.critical, v.colors.critical),
    },
    caution, critical,
    paceWarning: enabled("paceWarning"), elapsedLine: enabled("elapsedLine"), forecast: enabled("forecast"), reset: enabled("reset"),
    toolList: Array.isArray(k.toolList) ? TOOLS.filter((a) => k.toolList.includes(a)) : [...v.toolList],
  };
}

/** Move one threshold by a step while keeping a five-point gap. */
export function changeThreshold({ caution, critical }, space, direction) {
  const step = direction * THRESHOLD_STEP;
  return space === "caution"
    ? { caution: Math.min(critical - THRESHOLD_STEP, Math.max(5, caution + step)), critical }
    : { caution, critical: Math.min(100, Math.max(caution + THRESHOLD_STEP, critical + step)) };
}

/** Round the displayed percentage and show its complement in remaining mode. */
export function visiblePercent(percent, show) {
  if (!Number.isFinite(percent)) return null;
  const full = Math.round(percent);
  return show === "remaining" ? Math.max(0, 100 - full) : full;
}

/** Choose the fill and line color from the theme, tool and warning level. */
export function fillColor(setting, level, themeColor, toolColor) {
  const normal = setting.colors.normal ?? themeColor;
  if (setting.coloring === "single") return normal;
  if (level !== "normal") return setting.colors[level];
  return setting.coloring === "tool" ? toolColor ?? normal : normal;
}

/** Generate clockwise ring points from the top as percentages of the bounds. */
export function ringPoint(ratio, radius = 40) {
  const angle = ratio * 2 * Math.PI;
  return [50 + radius * Math.sin(angle), 50 - radius * Math.cos(angle)];
}

export function ringPoints(percent, radius) {
  const ratio = Math.min(1, Math.max(0, percent / 100));
  const component = Math.ceil(ratio * 48);
  return component ? Array.from({ length: component + 1 }, (_, i) => ringPoint(ratio * i / component, radius)) : [];
}
