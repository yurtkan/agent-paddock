// The header watcher synchronizes project selection, screens and terminal content, and runs new-project requests.
import { t } from "../core/language.js";
import { checking, exec, home, machines, panes, readTextFile, spaces, run, shared, setShared, notify, window } from "herdr";
import {
  SPACE_FOLDERS, SCREENS, currentSpaces, platform, goToScreen, selectProject, openProject, findProject, saveProject, selectedProject, listState, pathKey, layoutScreen, newIdentity, selectBody, selectSpace, wasClosed,
} from "../shared/project.js";

import { observeSpace, trackSpace, firstTerminals } from "../core/space-folder.js";
import { gitRoot } from "../shared/git.js";
import { filePath } from "../shared/board.js";
import { lastSelection } from "../core/speed.js";

export const activeStates = ["requested", "running", "opening"];

const LAST_REMOTE_MACHINE = "agent-paddock.lastRemoteMachine";

// Use remote scope only when the active space is remote and no local project is selected.
export function remoteTerminalScope(spaceList, machineList, project, lastMachine = null) {
  const active = spaceList.find((s) => s.active);
  const machine = active ? active.machine : lastMachine;
  if (project || !machine) return null;
  const state = machineList.find((x) => x.name === machine)?.layout ?? "unavailable";
  const space = state === "ready" ? active ?? null : null;
  return {
    machine, state, space,
    spaceList: state === "ready" ? spaceList.filter((s) => s.machine === machine) : [],
  };
}

export function selectRemoteAgents(scope, agentList) {
  const ids = new Set(scope.spaceList.map((s) => s.id));
  return agentList.filter((a) => ids.has(a.space));
}

export function terminalBody({ remote, active, selected, localState, transition }) {
  if (remote) return { body: remote.space ? "main" : "empty-terminal" };
  if (localState !== "ready") return active?.machine ? { body: "empty-terminal" } : null;
  const matches = selected ? selected.spaceList.includes(active?.id) : Boolean(active && !active.machine);
  if (matches) return transition ? null : { body: "main" };
  return { body: "empty-terminal", space: transition ? undefined : selected?.spaceList[0] };
}

export const readRemoteTerminal = (project, spaceList = spaces()) =>
  remoteTerminalScope(spaceList, machines(), project, sessionStorage.getItem(LAST_REMOTE_MACHINE));

function rememberRemoteMachine(active) {
  // Remember the last remote machine on disconnect. Clear it after selecting a local space.
  if (!active) return;
  const previous = sessionStorage.getItem(LAST_REMOTE_MACHINE);
  const name = active.machine ?? null;
  if (name === previous) return;
  if (name) sessionStorage.setItem(LAST_REMOTE_MACHINE, name);
  else sessionStorage.removeItem(LAST_REMOTE_MACHINE);
}

export default class Watcher {
  spaceTracking = new Map();
  roots = new Map();
  boardProbes = new Map();

  start(cx) {
    if (checking()) return;
    // An operation interrupted by a previous app exit cannot resume.
    const operation = shared("agent-paddock.download");
    if (activeStates.includes(operation?.state)) this.write({ state: "error", error: t("The operation was interrupted. Check the folder and try again.") });
    setShared("agent-paddock.quotaWindow", null);
    this.pendingRestore = { screen: shared("agent-paddock.screen"), path: shared("agent-paddock.project"),
      identity: shared("agent-paddock.selectionId"), screenLoaded: false };
    cx.timer.after(0, (cx) => this.tick(cx));
    cx.timer.every(1000, (cx) => this.tick(cx));
  }

  write(fields) { setShared("agent-paddock.download", { ...shared("agent-paddock.download"), ...fields }); }

  tick(cx) {
    if (checking()) return;
    this.watchFolders();
    if (this.pendingRestore && layoutScreen()) {
      rememberRemoteMachine(spaces().find((s) => s.active));
      const record = this.pendingRestore;
      const state = listState();
      const last = lastSelection(record.screen, record.path, SCREENS.map(([id]) => id), record.path && findProject(record.path));
      if (!record.screenLoaded) {
        record.screenLoaded = true;
        if (shared("agent-paddock.screen") === record.screen && layoutScreen() !== last.screen) goToScreen(last.screen);
      }
      const active = spaces().find((s) => s.active && !s.machine);
      const awaitingFirstRoot = record.path && !last.path && active && this.roots.get(this.spaceTracking.get(active.id)?.key)?.waiting;
      if ((state === "loading" || awaitingFirstRoot) && shared("agent-paddock.selectionId") === record.identity) return;
      this.pendingRestore = null;
      this.compare();
      if (shared("agent-paddock.selectionId") === record.identity && (state === "ready" || last.path)) selectProject(last.path);
      return;
    }
    // When the window is hidden, handle only pending work.
    if (window()?.visible !== false) {
      const screen = layoutScreen();
      if (screen && screen !== shared("agent-paddock.screen")) setShared("agent-paddock.screen", screen);
    }
    this.compare();
    this.apply();
    this.sync();
    this.launch(cx);
  }

  watchFolders() {
    const now = Date.now();
    const saved = shared("agent-paddock.projects") ?? [];
    const homeFolder = home();
    const system = platform();
    const operation = shared("agent-paddock.download");
    // A project may be a subfolder of a repository.
    const candidates = operation?.state === "opening" ? [...saved, operation.target] : saved;
    const first = firstTerminals(panes());
    const tracking = new Map();
    const used = new Set();
    for (const s of spaces()) {
      if (s.machine) continue;
      const observation = observeSpace(s, first.get(s.tabs[0]?.id));
      const k = observation.cwd && pathKey(observation.cwd);
      if (k) {
        used.add(k);
        this.probeRoot(k, observation.cwd, system, now);
      }
      const state = trackSpace(this.spaceTracking.get(s.id), observation, now, {
        root: this.roots.get(k)?.root, saved: candidates, home: homeFolder, platform: system,
      });
      tracking.set(s.id, state);
      if (state.folder) this.probeBoard(state.folder, saved, homeFolder, now);
    }
    this.spaceTracking = tracking;
    const result = Object.fromEntries([...tracking].map(([id, { folder, branch }]) => [id, { folder, branch }]));
    const previous = shared(SPACE_FOLDERS) ?? {};
    const hasChanged = Object.keys(previous).length !== tracking.size || Object.entries(result).some(([id, space]) =>
      previous[id]?.folder !== space.folder || previous[id]?.branch !== space.branch);
    if (hasChanged) setShared(SPACE_FOLDERS, result);
    for (const [k, record] of this.roots) {
      if (!used.has(k) && !record.waiting && now >= record.next) this.roots.delete(k);
    }
    for (const [k, next] of this.boardProbes) {
      if (now >= next) this.boardProbes.delete(k);
    }
  }

  probeRoot(k, cwd, system, now) {
    const record = this.roots.get(k) ?? {};
    if (record.waiting || now < record.next) return;
    record.waiting = true;
    this.roots.set(k, record);
    gitRoot(cwd, system).then((root) => {
      Object.assign(record, { root, waiting: false, next: Date.now() + (root ? 60000 : 5000) });
    });
  }

  probeBoard(path, saved, homeFolder, now) {
    const k = pathKey(path);
    if (k === pathKey(homeFolder) || saved.some((y) => pathKey(y) === k)) return;
    if (now < this.boardProbes.get(k)) return;
    this.boardProbes.set(k, now + 5000);
    const identity = shared("agent-paddock.selectionId") ?? 0;
    readTextFile(filePath(path)).then((text) => {
      if (text !== null && !wasClosed(path, identity)) saveProject(path);
    }, () => {});
  }

  // Update terminal content immediately from render and defer shared writes.
  draw(cx) {
    if (this.pendingRestore) return;
    const hasChanged = this.compare();
    const operation = this.required();
    if (operation?.body) selectBody(operation.body);
    if (hasChanged || operation?.space) cx.spawn(async (cx) => {
      await cx.sleep(0);
      this.apply();
      this.sync();
    });
    this.launch(cx);
  }

  // Start deferred work through cx.spawn when called from render.
  launch(cx) {
    if (!this.isRunning && shared("agent-paddock.download")?.state === "requested") this.execute(cx);
  }

  // Record changes to the active space or project.
  // An undefined previous space means it has not been checked. Null means there is no space.
  compare() {
    const list = currentSpaces();
    if (!list.length) {
      if (listState() === "ready") this.lastSpace = null;
      return false;
    }
    const active = list.find((s) => s.active);
    if (!active) return false;
    const previous = this.lastSpace;
    const folder = !active.machine && active.folder ? pathKey(active.folder) : null;
    if (previous === active.id && this.lastFolder === folder) return false;
    this.lastSpace = active.id;
    this.lastFolder = folder;
    if (previous === undefined) return false;
    this.change = { previous, active, identity: shared("agent-paddock.selectionId") };
    return true;
  }

  // Follow external space changes only when a specific project is selected.
  apply() {
    const activeArea = currentSpaces().find((s) => s.active);
    rememberRemoteMachine(activeArea);
    const change = this.change;
    if (!change) return;
    this.change = null;
    const { previous, active, identity } = change;
    // Discard the deferred selection if a newer project or space is active.
    if (shared("agent-paddock.selectionId") !== identity || activeArea?.id !== active.id || activeArea.folder !== active.folder) return;
    // Keep project selection when the previous space closed.
    if (previous !== null && !spaces().some((s) => s.id === previous)) return;
    const selected = shared("agent-paddock.project");
    if (active.folder && !active.machine && selected && pathKey(selected) === pathKey(active.folder)) return;
    // Stale operations must not restore previous selections. The first space may have opened from our own request.
    if (previous !== null) newIdentity();
    if (active.machine || !active.folder || !selected) return;
    const project = findProject(active.folder);
    if (project) setShared("agent-paddock.project", project.path);
  }

  required() {
    const spaceList = spaces();
    const selected = selectedProject();
    return terminalBody({
      remote: readRemoteTerminal(selected, spaceList), active: spaceList.find((s) => s.active),
      selected, localState: listState(), transition: Boolean(this.change),
    });
  }

  sync() {
    const operation = this.required();
    if (operation?.space) selectSpace(operation.space);
    else if (operation) selectBody(operation.body);
  }

  async git(args) {
    let r;
    try {
      r = await exec("git", args, { timeout: 600000 });
    } catch (e) {
      throw new Error(t("Couldn't run git. Check that Git is installed. ({error})", { error: e?.message ?? e }));
    }
    if (r.code === 0) return;
    const rows = r.stderr.split("\n").filter((s) => s.trim());
    const reasons = rows.filter((s) => /^(fatal|error):/.test(s));
    const reason = (reasons.length ? reasons : rows).slice(-3).join("\n") || t("git exited with code {code}.", { code: r.code });
    throw new Error(`${reason}\n${t("Check the address, folder and access rights, then try again.")}`);
  }

  execute(cx) {
    this.isRunning = true;
    const { kind, address, target, ready, identity } = shared("agent-paddock.download");
    cx.spawn(async (cx) => {
      await cx.sleep(0);
      try {
        // Check that a previously prepared folder still exists and is a repository root.
        const skip = kind === "folder" || (ready && (await exec("git", ["-C", target, "rev-parse", "--show-cdup"]).then((r) => r.code === 0 && !r.stdout.trim(), () => false)));
        if (!skip) {
          this.write({ state: "running", ready: false });
          // Git init creates the folder if needed.
          await this.git(kind === "github" ? ["clone", "--", address, target] : ["init", "--", target]);
        }
        this.write({ state: "opening", ready: true });
        await openProject(cx, target, identity);
        // Drop the request if the project closes during preparation.
        if (wasClosed(target, identity)) setShared("agent-paddock.download", null);
        else {
          this.write({ state: "done" });
          if (!shared("agent-paddock.quotaWindow")) notify({ title: t("Project ready"), body: target, level: "success" });
        }
      } catch (e) {
        const error = String(e?.message ?? e);
        this.write({ state: "error", error });
        if (!shared("agent-paddock.quotaWindow")) notify({ title: t("Couldn't add the project"), body: error, level: "error" });
      }
      this.isRunning = false;
    });
  }
}
