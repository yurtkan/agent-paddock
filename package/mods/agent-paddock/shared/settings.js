import { language, t } from "../core/language.js";
import { hc, readTextFile, openOverlay, run, settings, shared, setShared, spaces } from "herdr";
import { parseSettings } from "../core/settings.js";
import { parseUsageSettings } from "../core/usage-settings.js";
import { parseSelection } from "../core/themes.js";
import { pathKey, goToScreen, menuWidth, selectProject, projects, selectedProject } from "./project.js";
import { METRICS } from "./theme.js";
import { runNode } from "./quota.js";

export const settingsFile = (path) => `${path.replace(/[\\/]+$/, "")}/.herdr/settings.json`;

export async function readSettings(path) {
  const file = settingsFile(path);
  try {
    const text = await readTextFile(file);
    return { text, settingsData: parseSettings(text) };
  } catch (e) {
    throw new Error(`${e?.message ?? e} ${t("Fix {file} and try again.", { file })}`);
  }
}

export async function writeSettings(path, settingsData, previous) {
  const r = await runNode("board.mjs", ["--project", path, "write-settings", JSON.stringify({ settingsData, previous })]);
  if (r.code !== 0) throw new Error(r.stderr.trim() || t("Could not save settings. Try again."));
}

export const openSettings = (path) =>
  openOverlay({ mod: "agent-paddock", kind: "dialog", modal: true, width: 520, height: 480, ...glassFrame(), props: { component: "settings", path } });

const APPROVAL = "agent-paddock.instructionsApproval";
export const needsApproval = (path, instructions) => Boolean(instructions && shared(APPROVAL)?.[pathKey(path)] !== instructions);
export const approveInstructions = (path, instructions) => setShared(APPROVAL, { ...shared(APPROVAL), [pathKey(path)]: instructions });

/** Read the Paddock settings from shared state. */
export function paddockSettings() {
  const setting = { startup: "last", notification: true, officeMotion: true, ...shared("agent-paddock.settings") };
  return { ...setting, language: setting.language === "tr" ? "tr" : "en" };
}
export const writePaddockSettings = (change) => setShared("agent-paddock.settings", { ...paddockSettings(), ...change });

/** Share the usage settings across the sidebar, Usage and Overview. */
export const usageSettings = () => parseUsageSettings(shared("agent-paddock.settings.usage"));
export const writeUsageSettings = (change) => setShared("agent-paddock.settings.usage", { ...usageSettings(), ...change });

// Let glass popups draw their own corners.
const glassFrame = () => (parseSelection(shared("agent-paddock.theme")).glass ? { frame: "none" } : {});

export function openPaddockSettings() {
  const zoom = settings().zoom ?? 1;
  const { width, height } = globalThis.window.viewport_size();
  const fit = (width, quotaWindow) => Math.max(1, Math.min(width, Math.floor(quotaWindow / zoom) - 24));
  openOverlay({ mod: "agent-paddock", kind: "dialog", width: fit(680, width), height: fit(560, height),
    ...glassFrame(), props: { component: "paddock-settings" } });
}

// Anchor the theme window beside the menu at the bottom.
export function openTheme() {
  const zoom = settings().zoom ?? 1;
  const viewportHeight = globalThis.window.viewport_size().height;
  // Provide a fixed height for bottom alignment.
  // Allow 680 px for the full body, with scrolling if the window is shorter.
  const height = Math.max(1, Math.min(680, Math.floor(viewportHeight / zoom) - 24));
  openOverlay({ mod: "agent-paddock", kind: "popup", at: { x: (menuWidth() + METRICS.edge) * zoom, y: viewportHeight - (height + 12) * zoom },
    width: 340, height, ...glassFrame(), props: { component: "theme-menu", height: height } });
}

export const MACHINE_ROW_HEIGHT = 32;
export const MACHINE_BUTTON_HEIGHT = 36;
// Leave 12 px for the edge and 8 px for menu padding.
export const MENU_FOOTER_MARGIN = 20;
export const activeMachine = () => spaces().find((s) => s.active)?.machine ?? null;
export const machineLabel = (name) => name ?? t("This computer");
export const machineIcon = (name) => name === null ? "monitor" : "machine";

export function machineList(core) {
  // Use the persistent machine registry to omit temporary connections.
  const persistent = new Set(core.filter((x) => !x?.temporary && typeof x?.name === "string" && x.name).map((x) => x.name));
  return [null, ...[...persistent].sort((a, b) => a.localeCompare(b, language()))];
}

export function selectMachine(name) {
  const spaceList = spaces().filter((s) => (s.machine ?? null) === name);
  const space = spaceList.find((s) => s.active) ?? spaceList[0];
  const project = selectedProject();
  if (project && !project.spaceList.includes(space?.id)) selectProject(null);
  if (space) run("space.select", { id: space.id });
  else run("space.new", { machine: name ?? "" });
  goToScreen("terminal");
}

let machineMenuGeneration = 0;
export function openMachineMenu(cx, once) {
  const generation = ++machineMenuGeneration;
  cx.spawn(async () => {
    let core = [];
    let error = null;
    try {
      const result = await hc(["machine", "ls", "--json"]);
      if (result.code !== 0) throw new Error(t("Could not read the machine list."));
      core = JSON.parse(result.stdout).machines;
      if (!Array.isArray(core)) throw new Error(t("Could not read the machine list."));
    } catch {
      error = t("Could not read machines. Reopen the menu.");
    }
    if (generation !== machineMenuGeneration) return;
    const names = machineList(Array.isArray(core) ? core : []);
    const zoom = settings().zoom ?? 1;
    const viewportHeight = globalThis.window.viewport_size().height;
    const bottom = MENU_FOOTER_MARGIN + MACHINE_BUTTON_HEIGHT + 4;
    const content = (names.length + 2) * MACHINE_ROW_HEIGHT + 27 + (error ? 40 : 0);
    const height = Math.max(1, Math.min(320, content, Math.floor(viewportHeight / zoom) - bottom - 4));
    once?.();
    openOverlay({ mod: "agent-paddock", kind: "popup", frame: "none",
      at: { x: MENU_FOOTER_MARGIN * zoom, y: Math.max(0, viewportHeight - (bottom + height) * zoom) },
      width: 220, height, props: { component: "machine-menu", height: height, names, error } });
  });
}

/** Share the lower menu rows with search. */
export const MENU_FOOTER = [
  ["herdr-settings", "Herdr settings", "gear", () => run("app.settings", { section: "look" })],
  ["paddock-settings", "Paddock settings", "sliders", openPaddockSettings],
  ["theme", "Theme", "palette", openTheme],
  ["machines", "Machines", "machine", openMachineMenu],
];
