// Share the read lock and snapshot between quota views.
import { t } from "../core/language.js";
import { checking, knownAgents, setShared, shared, window } from "herdr";
import { addQuotaHistory } from "../core/quota.js";
import { activeScreen } from "./project.js";
import { readQuota } from "./quota.js";

const KEY = "agent-paddock.quota";
const HISTORY = "agent-paddock.quota.history";
const READ_INTERVAL = 60_000;
let read = null;
let lastTrial = -Infinity;

export const quotaData = () => shared(KEY) ?? {};
const isReadValid = (request, now) => request === read && now - request.start < READ_INTERVAL;
export const quotaLoading = (now = Date.now()) => Boolean(read && isReadValid(read, now));

function isVisible(screen) {
  return window()?.visible === true && activeScreen() === screen;
}

function readHistory() {
  try {
    const data = JSON.parse(localStorage.getItem(HISTORY));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export async function refreshQuota(screen, manual = false) {
  if (checking() || !isVisible(screen)) return;
  const now = Date.now();
  if (quotaLoading(now)) return;
  if (!manual && now - lastTrial < READ_INTERVAL) return;
  lastTrial = now;
  const request = { start: now };
  read = request;
  const previous = quotaData();
  try {
    setShared(KEY, { ...previous, trial: now });
    const [result, programs] = await Promise.all([
      readQuota(),
      knownAgents().catch(() => null),
    ]);
    if (!isReadValid(request, Date.now())) return;
    if (!Number.isFinite(result?.readAt) || !Array.isArray(result.toolList)) {
      throw new Error(t("Invalid quota record. Check the Agent Paddock installation."));
    }
    const previousHistory = previous.pastEntries ?? readHistory();
    const pastEntries = addQuotaHistory(previousHistory, result);
    const toolList = result.toolList.map((tool) => {
      const record = previous.toolList?.find((a) => a.id === tool.id);
      const installed = programs?.find((p) =>
        p.key === tool.id || p.run?.[0] === tool.id || (tool.id === "agy" && p.key === "antigravity"))?.installed;
      const lastGood = tool.state === "ok" ? { ...tool, readAt: result.readAt } : record?.lastGood ?? null;
      return { ...tool, installed: installed ?? record?.installed ?? null, lastGood };
    });

    let historyError = null;
    try {
      // Keep the local quota history cache current.
      if (pastEntries.length) {
        const text = JSON.stringify(pastEntries);
        if (localStorage.getItem(HISTORY) !== text) localStorage.setItem(HISTORY, text);
      }
    } catch {
      historyError = t("Could not save the weekly history.");
    }
    setShared(KEY, { toolList, pastEntries, historyError, trial: now, error: null });
  } catch (error) {
    if (!isReadValid(request, Date.now())) return;
    setShared(KEY, { ...previous, trial: now, error: String(error?.message ?? error) });
  } finally {
    if (read === request) read = null;
  }
}

export function watchQuota(cx, screen) {
  if (checking()) return;
  let lastMinute;
  const update = (cx) => {
    if (!isVisible(screen)) return;
    const minute = Math.floor(Date.now() / READ_INTERVAL);
    if (minute !== lastMinute) {
      lastMinute = minute;
      cx.notify();
    }
    void refreshQuota(screen);
  };
  cx.timer.after(0, update);
  cx.timer.every(1000, update);
}
