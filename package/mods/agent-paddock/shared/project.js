// A project is a folder from an open space or the saved project list.
import { t } from "../core/language.js";
import { spaces, panes, agents, machines, layout, run, shared, setShared, window, openOverlay, terminals, settings, home, appHome, readTextFile, writeTextFile } from "herdr";
import { observeSpace, spaceFolder, firstTerminals } from "../core/space-folder.js";
import { normalizePathKey } from "../core/path.js";
import { childTerminals } from "../core/child-terminals.js";
import { METRICS, THEME } from "./theme.js";
import { parseSelection } from "../core/themes.js";
import { selectionCache, themeWriter } from "../core/theme-writer.js";

export const SCREENS = [
  ["overview", "Overview", "home"],
  ["tasks", "Tasks", "board"],
  ["terminal", "Terminal", "term"],
  ["usage", "Usage", "use"],
  ["office", "Office", "office"],
];

export const folderLabel = (path) => path.split(/[\\/]/).filter(Boolean).pop() ?? path;
// Prefer the name supplied when adding the project.
export const projectLabel = (path) => shared("agent-paddock.names")?.[pathKey(path)] || folderLabel(path);
export const platform = () => window()?.platform ?? "macos";
export const pathKey = (path) => normalizePathKey(path, platform());

export const SPACE_FOLDERS = "agent-paddock.spaceFolders";

/** Resolve current project folders for local spaces. Return remote spaces as reported. */
export function currentSpaces(spaceList = spaces()) {
  const record = shared(SPACE_FOLDERS) ?? {};
  const first = firstTerminals(panes());
  const env = { saved: saved(), home: home(), platform: platform() };
  return spaceList.map((s) => {
    if (s.machine) return s;
    const matches = Object.hasOwn(record, s.id) ? record[s.id] : null;
    if (matches) return { ...s, ...matches };
    const observation = observeSpace(s, first.get(s.tabs[0]?.id));
    return { ...s, folder: spaceFolder({ ...observation, ...env }), branch: observation.branch };
  });
}

export const localSpaces = () => currentSpaces(spaces().filter((s) => !s.machine));

export function projects() {
  const list = new Map();
  const add = (path) => {
    const k = pathKey(path);
    if (!list.has(k)) list.set(k, { path, name: projectLabel(path), branch: null, spaceList: [] });
    return list.get(k);
  };
  for (const s of localSpaces()) {
    if (!s.folder) continue;
    const p = add(s.folder);
    p.spaceList.push(s.id);
    p.branch ??= s.branch;
  }
  for (const path of shared("agent-paddock.projects") ?? []) add(path);
  return [...list.values()];
}

export function findProject(path) {
  const k = pathKey(path);
  return projects().find((p) => pathKey(p.path) === k) ?? null;
}

/** Local space inventory state. */
export const listState = () => machines().find((x) => x.name === null)?.layout ?? "ready";

/** Keep the selected path while inventories are loading, unavailable or missing it. Derive a display name from the path. */
export function selectedProject() {
  const path = shared("agent-paddock.project");
  return path ? (findProject(path) ?? { path, name: projectLabel(path), branch: null, spaceList: [] }) : null;
}

/** Use a request ID to prevent older asynchronous work from changing selection. */
export function newIdentity() {
  const identity = (shared("agent-paddock.selectionId") ?? 0) + 1;
  setShared("agent-paddock.selectionId", identity);
  return identity;
}
const current = (identity) => shared("agent-paddock.selectionId") === identity;

const saved = () => shared("agent-paddock.projects") ?? [];
export function saveProject(path) {
  const k = pathKey(path);
  if (!saved().some((y) => pathKey(y) === k)) setShared("agent-paddock.projects", [...saved(), path]);
}

/** The terminal body shows the active tab or the empty state. */
export function selectBody(body) {
  if (isInStack("terminal-body") !== body) run("layout.select", { stack: "terminal-body", child: body });
}

/** Show the empty state while switching spaces. The header restores the active terminal. */
export function selectSpace(id) {
  selectBody("empty-terminal");
  run("space.select", { id });
}

/** Update the selection and activate an existing space when available. */
export function selectProject(path) {
  newIdentity();
  const active = spaces().find((s) => s.active);
  const project = path ? findProject(path) : null;
  const matches = path ? Boolean(project?.spaceList.includes(active?.id)) : Boolean(active && !active.machine);
  if (!matches) selectBody("empty-terminal");
  setShared("agent-paddock.project", path);
  if (!matches && project?.spaceList.length) run("space.select", { id: project.spaceList[0] });
}

/** Find child agents without panes that close with these terminals. */
export const helpers = (closedItems) => childTerminals(terminals(), closedItems, panes().map((p) => p.terminal).filter(Boolean));

/** Collect affected spaces and terminal counts together with a signature for confirmation. */
export function closeTarget(path) {
  const k = pathKey(path);
  const matching = localSpaces().filter((s) => s.folder && pathKey(s.folder) === k);
  const tabs = new Set(matching.flatMap((s) => s.tabs.map((colors) => colors.id)));
  const terminalList = panes().filter((p) => p.terminal && tabs.has(p.tab)).map((p) => p.terminal);
  const spaceList = matching.map((s) => s.id);
  const bottom = helpers(terminalList).map((colors) => colors.address);
  return { path, spaceList, terminal: terminalList.length, helper: bottom.length, signature: [...spaceList, ...terminalList, ...bottom].sort().join() };
}

/** Check whether the folder closed after the request was created. */
export const wasClosed = (path, identity) => (shared("agent-paddock.closed")?.[pathKey(path)] ?? 0) > identity;

/** Close the project's local terminals, remove the project and cancel pending opens. */
export function closeProject({ path, spaceList }) {
  const k = pathKey(path);
  setShared("agent-paddock.closed", { ...shared("agent-paddock.closed"), [k]: newIdentity() });
  const selected = shared("agent-paddock.project");
  if (selected && pathKey(selected) === k) setShared("agent-paddock.project", null);
  setShared("agent-paddock.projects", saved().filter((y) => pathKey(y) !== k));
  if (spaces().some((s) => s.active && spaceList.includes(s.id))) selectBody("empty-terminal");
  for (const id of spaceList) run("space.close", { id, confirmed: true });
}

export const openNewProject = () =>
  openOverlay({ mod: "agent-paddock", kind: "dialog", modal: true, width: 600, height: 0.76, frame: "none", props: { component: "new-project" } });

/** Collapse the menu to icons at 860 px and below. */
export const isNarrow = () => globalThis.window.viewport_size().width / (settings().zoom ?? 1) <= 860;
export const menuWidth = () => (isNarrow() ? METRICS.narrowMenu : METRICS.menu);

export function openProjectMenu() {
  // Include the 48 px rows, divider and internal padding.
  const heightValue = Math.min(480, Math.max(1, projects().length) * 48 + 48 + 17 + 44 + 18);
  openOverlay({ mod: "agent-paddock", kind: "popup", at: { x: menuWidth() + METRICS.edge, y: METRICS.top - METRICS.edge + 4 }, width: 360, height: heightValue,
    ...(parseSelection(shared(THEME)).glass && { frame: "none" }), props: { component: "project-menu" } });
}

export const openAgentMenu = () =>
  openOverlay({ mod: "agent-paddock", kind: "popup", width: 260, height: 320,
    ...(parseSelection(shared(THEME)).glass && { frame: "none" }), props: { component: "launch-menu" } });

export function localAgents() {
  const local = new Set(localSpaces().map((s) => s.id));
  return agents().filter((a) => local.has(a.space));
}
export const projectAgents = (project) => agents().filter((a) => project.spaceList.includes(a.space));
/** Return waiting agents for the selected project or all projects. */
export function pendingItems() {
  const p = selectedProject();
  return (p ? projectAgents(p) : localAgents()).filter((a) => a.status === "blocked");
}

const node = (n, id) => (n?.id === id ? n : (n?.children ?? []).map((c) => node(c, id)).find(Boolean));
export const isInStack = (id) => node(layout(), id)?.active ?? null;
export const layoutScreen = () => isInStack("screens");
// Read the active layout because another command can change the screen.
export const activeScreen = () => layoutScreen() ?? shared("agent-paddock.screen") ?? "overview";
export function goToScreen(screen) {
  run("layout.select", { stack: "screens", child: screen });
  setShared("agent-paddock.screen", screen);
}

export const THEME_REQUEST = "agent-paddock.themeRequest";
export const THEME_ERROR = "agent-paddock.themeError";
const THEME_RECORD = "agent-paddock.themeRecord";
const THEME_PROCESSED = "agent-paddock.themeHandled";

const cache = selectionCache(() => parseSelection(shared(THEME)), (selection) => setShared(THEME, selection));
export const themeSelection = () => cache.take();

const layoutFile = () => `${appHome()}/layouts/agent-paddock.json`;
const author = themeWriter({
  read: () => readTextFile(layoutFile()),
  write: (text, expected) => writeTextFile(layoutFile(), text, expected),
  selection: themeSelection,
  current: () => layout(),
  // A trial copy has no package digest, so startup leaves its layout as it is.
  packageData: async () => (await readTextFile(`${appHome()}/mods/agent-paddock/package-digest.txt`))?.trim() || null,
  lastRecord: () => shared(THEME_RECORD) ?? null,
  writeRecord: (record) => setShared(THEME_RECORD, record),
});

/** Serialize theme writes through the menu. Skip if another layout is active or the file already matches. */
export async function applyTheme() {
  if (shared("layout") !== "agent-paddock") return;
  // An automatic startup request preserves a manually edited layout.
  const request = shared(THEME_REQUEST) ?? null;
  const startup = request === (shared(THEME_PROCESSED) ?? null);
  setShared(THEME_PROCESSED, request);
  try {
    await author({ startup });
    setShared(THEME_ERROR, null);
  } catch (e) {
    setShared(THEME_ERROR, `${t("Could not apply the theme.")} ${e?.message ?? e}`);
  }
}

export function selectTheme(change) {
  cache.select(change);
  setShared(THEME_REQUEST, newIdentity());
}

/** Open a space if needed, add the project and select it only while the request is still current. */
export async function openProject(cx, path, identity) {
  const k = pathKey(path);
  // Keep the active space when several use the same folder.
  const find = () => {
    const matching = localSpaces().filter((s) => s.folder && pathKey(s.folder) === k);
    return matching.find((s) => s.active) ?? matching[0];
  };
  const wait = async (condition) => {
    for (let i = 0; i < 50 && !condition(); i++) await cx.sleep(200);
    return condition();
  };
  if (wasClosed(path, identity)) return false;
  if (!find()) {
    run("space.new", { folder: path, machine: "", focus: false });
    const arrived = await wait(() => wasClosed(path, identity) || Boolean(find()));
    if (!arrived) throw new Error(t("The folder is ready but the space did not open. Try again; only the open step will run."));
  }
  // If the project closed while waiting, leave any opened space alone and discard the request.
  if (wasClosed(path, identity)) return false;
  saveProject(path);
  if (!current(identity)) return false;
  if (!find().active) selectBody("empty-terminal");
  setShared("agent-paddock.project", path);
  if (!find().active) run("space.select", { id: find().id });
  const active = await wait(() => !current(identity) || Boolean(find()?.active));
  if (!current(identity)) return false;
  if (!active) throw new Error(t("The space opened but could not be activated. Select the project again."));
  return true;
}
