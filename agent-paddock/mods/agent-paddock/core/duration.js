import { t } from "./language.js";
import { forecast } from "./quota.js";
import { thresholdSuffix } from "./language/core-tr.js";
import { USAGE_DEFAULT } from "./usage-settings.js";

const MINUTE = 60_000;

export function duration(ms) {
  if (!Number.isFinite(ms)) return null;
  const minute = Math.max(0, Math.round(ms / MINUTE));
  const hours = Math.floor(minute / 60);
  const day = Math.floor(hours / 24);
  if (day) return hours % 24 ? t("{days}d {hours}h", { days: day, hours: hours % 24 }) : t("{days}d", { days: day });
  if (hours) return minute % 60 ? t("{hours}h {minutes}m", { hours: hours, minutes: minute % 60 }) : t("{hours}h", { hours: hours });
  return t("{minutes}m", { minutes: minute });
}

export function timeAgo(time, now) {
  return Number.isFinite(time) ? t("{duration} ago", { duration: duration(now - time) }) : null;
}

export const measurementTime = (data, now) => Math.min(data.dataTime ?? data.readAt, now);

export function measurementAge(dataTime, now, thresholdMinutes = 60) {
  return Number.isFinite(dataTime) && (thresholdMinutes === null || now - dataTime > thresholdMinutes * MINUTE)
    ? t("measured {duration}", { duration: timeAgo(dataTime, now) }) : null;
}

export function usageResetText(time, now) {
  if (!Number.isFinite(time) || time <= now) return resetText(time, now);
  const remaining = time - now;
  const minutes = Math.round(remaining / MINUTE);
  const hours = Math.floor(remaining / (60 * MINUTE));
  const timeText = hours >= 24 ? t("{days}d {hours}h", { days: Math.floor(hours / 24), hours: hours % 24 })
    : minutes >= 60 ? t("{hours}h {minutes}m", { hours: Math.floor(minutes / 60), minutes: minutes % 60 }) : t("{minutes}m", { minutes });
  return t("resets in {duration}", { duration: timeText });
}

export const limitReached = (percent) => Math.round(percent) >= 100;
export const hasResetPassed = (time, now) => Number.isFinite(time) && time <= now;

export function resetText(time, now) {
  if (!Number.isFinite(time)) return t("Reset time unknown.");
  if (hasResetPassed(time, now)) return t("Reset time has passed.");
  return t("Resets in {duration}.", { duration: duration(time - now) });
}

export function forecastText(quotaWindow, projection, now) {
  if (hasResetPassed(quotaWindow.reset, now)) return resetText(quotaWindow.reset, now);
  if (limitReached(quotaWindow.percent)) {
    if (quotaWindow.reset > now) return t("Limit reached, resets in {duration}.", { duration: duration(quotaWindow.reset - now) });
    return `${t("Limit reached.")} ${resetText(quotaWindow.reset, now)}`;
  }
  if (projection.forecastPercent === null) return t("Not enough data for a forecast.");
  if (projection.exceeds) {
    if (projection.completionTime <= now) return t("At this rate the limit may be reached. Refresh.");
    return t("At this rate it runs out in {duration}.", { duration: duration(projection.completionTime - now) });
  }
  return t("Enough at this rate.");
}

/** Thresholds use percent consumed. Pace compares usage with elapsed time at measurement. */
export function usageLevel(quotaWindow, measurement, now, setting = USAGE_DEFAULT) {
  if (hasResetPassed(quotaWindow.reset, now)) return "normal";
  if (limitReached(quotaWindow.percent) || quotaWindow.percent > setting.critical) return "critical";
  return quotaWindow.percent > setting.caution || (setting.paceWarning && forecast(quotaWindow, measurement).exceeds) ? "caution" : "normal";
}

/** Return the warning level and its detail text. */
export function quotaState(quotaWindow, measurement, now, setting = USAGE_DEFAULT) {
  const elapsedNow = hasResetPassed(quotaWindow.reset, now);
  const full = limitReached(quotaWindow.percent);
  const level = usageLevel(quotaWindow, measurement, now, setting);
  const projection = elapsedNow || full || !setting.paceWarning ? null : forecast(quotaWindow, measurement);
  const threshold = quotaWindow.percent > setting.critical ? setting.critical : setting.caution;
  const notice = elapsedNow ? resetText(quotaWindow.reset, now)
    : full || projection?.exceeds ? forecastText(quotaWindow, projection, now)
    : level === "normal" ? null
    : setting.show === "remaining" ? (quotaWindow.percent > setting.critical ? t("Critical threshold passed.") : t("Warning threshold passed."))
    : t("Usage passed {threshold}%.", { threshold, extra: thresholdSuffix(threshold) });
  return { elapsedNow, full, notice, level, warning: level !== "normal" };
}
