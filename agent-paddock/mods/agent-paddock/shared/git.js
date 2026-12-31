import { t } from "../core/language.js";
import { checking, closeOverlay, exec, openOverlay, panes, run, setShared } from "herdr";
import { goToScreen, findProject, selectProject } from "./project.js";
import { allLocalAgents } from "./reply.js";

import { gitCommand } from "../core/summary.js";
import { isAbsolutePath } from "../core/path.js";

export async function gitRoot(cwd, platform) {
  if (checking()) return null;
  const args = ["-C", cwd, "rev-parse", "--show-toplevel"];
  const option = { timeout: 3000 };
  try {
    let result = await exec(...gitCommand(platform, args), option);
    // Finder launches may lack the system Git path.
    if (platform === "macos" && result.code === 127) result = await exec("/usr/bin/git", args, option);
    const root = result.stdout.replace(/\r?\n$/, "");
    return result.code === 0 && isAbsolutePath(root, platform) ? root : null;
  } catch {
    return null;
  }
}

const SEARCH_WINDOW = "agent-paddock.searchWindow";

// Herdr cannot look up a specific overlay ID. The search view refreshes its own record while open.
const SEARCH_LIVE_MS = 1500;

function searchRecord() {
  const text = sessionStorage.getItem(SEARCH_WINDOW);
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function searchOpen(now = Date.now()) {
  const record = searchRecord();
  if (typeof record?.id === "string" && record.id && record.last > now) return record.id;
  if (sessionStorage.getItem(SEARCH_WINDOW) !== null) sessionStorage.removeItem(SEARCH_WINDOW);
  return null;
}

export function liveSearch(id, now = Date.now()) {
  if (id && searchRecord()?.id === id) saveSearch(id, now);
}

function saveSearch(id, now = Date.now()) {
  sessionStorage.setItem(SEARCH_WINDOW, JSON.stringify({ id, last: now + SEARCH_LIVE_MS }));
}

export function onSearchClosed(id) {
  if (searchRecord()?.id === id) sessionStorage.removeItem(SEARCH_WINDOW);
}

export function closeSearch(id) {
  try {
    closeOverlay(id);
  } finally {
    onSearchClosed(id);
  }
}

export function openSearch() {
  const isOpen = searchOpen();
  if (isOpen) return closeSearch(isOpen);
  const id = openOverlay({ mod: "agent-paddock", kind: "dialog", width: 600, height: 0.76, frame: "none", props: { component: "search" } });
  saveSearch(id);
}

export function goToTask(path, number) {
  if (!findProject(path)) throw new Error(t("The project is no longer open."));
  selectProject(path);
  goToScreen("tasks");
  setShared("agent-paddock.goToTask", { path, number });
}

export function goToAgent(path, address) {
  const p = findProject(path);
  const agent = allLocalAgents().find((a) => a.address === address && (!path || p?.spaceList.includes(a.space)));
  if (!agent) throw new Error(t("The agent is no longer open."));
  selectProject(path);
  goToScreen("terminal");
  run("agent.focus", { terminal: agent.open });
  if (panes().some((p) => p.terminal === agent.open)) run("pane.focus", { terminal: agent.open });
}
