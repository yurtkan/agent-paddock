import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

const mock = globalThis.remoteTerminalMock = {};
const moduleSource = (content) => "data:text/javascript," + encodeURIComponent(content);
const redirect = (names, extra = "") => moduleSource(names.map((name) =>
  `export const ${name} = (...a) => globalThis.remoteTerminalMock.${name}(...a);`).join("\n") + extra);
const project = redirect(["goToScreen", "selectProject", "openProject", "findProject", "saveProject", "selectedProject", "listState",
  "pathKey", "platform", "layoutScreen", "newIdentity", "selectBody", "selectSpace", "wasClosed", "localSpaces", "currentSpaces", "openAgentMenu"], "\nexport const SCREENS = [], SPACE_FOLDERS = 'folders';");
const modules = {
  herdr: redirect(["exec", "machines", "spaces", "run", "shared", "setShared", "notify", "window", "panes", "checking", "home", "readTextFile"]),
  "../shared/project.js": project,
  "../shared/git.js": moduleSource("export const gitRoot = null;"),
  "../shared/board.js": moduleSource("export const filePath = null;"),
  "gpui-kit": moduleSource("export const div = null;"),
  "gpui-base": moduleSource("export const Button = null, h_flex = null, ScrollHandle = null;"),
  "../shared/theme.js": moduleSource("export const color = null, METRICS = {};"),
  "../shared/components.js": moduleSource("export const agentLabel = null, toolSquare = null, icon = null, glassEnabled = () => false, glassArea = (el) => el, glassCard = (el) => el, glassRow = (el) => el, pill = () => 8, radius = () => 8;"),
  "../shared/close.js": moduleSource("export const requestClose = null;"),
  "./pane.js": moduleSource("export const paneButtons = null;"),
};
registerHooks({
  resolve: (name, context, next) => (Object.hasOwn(modules, name)
    ? { url: modules[name], shortCircuit: true } : next(name, context)),
});

const { default: Watcher, terminalBody, selectRemoteAgents, remoteTerminalScope } =
  await import("../agent-paddock/mods/agent-paddock/screens/watcher.js");
const { default: Tabs } = await import("../agent-paddock/mods/agent-paddock/screens/tabs.js");

const local = { id: "s1", machine: null, active: false, folder: "/project", tabs: [{ id: "local-tab", active: true }] };
const otherLocal = { id: "s2", machine: null, active: false, folder: "/project", tabs: [{ id: "other-local", active: true }] };
const active = { id: "remote/s1", machine: "remote", active: true, tabs: [{ id: "remote/t1", active: true }] };
const sameMachine = { id: "remote/s2", machine: "remote", tabs: [{ id: "remote/t2", active: true }] };
const anotherMachine = { id: "another/s1", machine: "another", tabs: [{ id: "another/t1", active: true }] };
const machines = [{ name: "remote", layout: "ready" }, { name: "another", layout: "ready" }];
const spaceList = [local, otherLocal, active, sameMachine, anotherMachine];
const localProject = { spaceList: ["s1", "s2"] };

test("Remote tabs follow the active space and open agents include all spaces on the machine", () => {
  const remote = remoteTerminalScope(spaceList, machines, null);
  assert.equal(remote.space, active);
  assert.deepEqual(remote.spaceList, [active, sameMachine]);
  assert.deepEqual(new Tabs().tabs(null, remote), active.tabs);
  const agentList = spaceList.map((s) => ({ space: s.id }));
  assert.deepEqual(selectRemoteAgents(remote, agentList), [{ space: "remote/s1" }, { space: "remote/s2" }]);
  assert.deepEqual(terminalBody({ remote, active, localState: "loading" }), { body: "main" });
});

test("Local project and This computer retain the local tab and terminal rules", () => {
  const tabs = new Tabs();
  assert.equal(remoteTerminalScope(spaceList, machines, localProject), null);
  assert.deepEqual(terminalBody({ remote: null, active, selected: localProject, localState: "ready" }),
    { body: "empty-terminal", space: "s1" });

  const localActive = { ...local, active: true };
  const returnSpaces = [localActive, otherLocal, { ...active, active: false }, sameMachine, anotherMachine];
  mock.localSpaces = () => returnSpaces.filter((s) => !s.machine);
  mock.pathKey = (path) => path;
  assert.equal(remoteTerminalScope(returnSpaces, machines, null, "remote"), null);
  assert.deepEqual(tabs.tabs(null, null), [{ id: "local-tab", active: true }, { id: "other-local", active: false }]);
  assert.deepEqual(tabs.tabs({ spaceList: ["s1"] }, null), [{ id: "local-tab", active: true }]);
  assert.deepEqual(terminalBody({ remote: null, active: localActive, localState: "ready" }), { body: "main" });
});

test("Hide stale remote tabs and agents on disconnect and restore the terminal on reconnect", () => {
  for (const state of ["loading", "unavailable"]) {
    const remote = remoteTerminalScope(spaceList, [{ name: "remote", layout: state }], null);
    assert.equal(remote.state, state);
    assert.equal(remote.space, null);
    assert.deepEqual(new Tabs().tabs(null, remote), []);
    assert.deepEqual(selectRemoteAgents(remote, [{ space: active.id }]), []);
    assert.deepEqual(terminalBody({ remote, active, localState: "ready" }), { body: "empty-terminal" });
  }
  const machineList = [{ name: "remote", layout: "unavailable" }];
  const separated = remoteTerminalScope([local, anotherMachine], machineList, null, "remote");
  assert.equal(separated.state, "unavailable");
  assert.equal(separated.machine, "remote");
  assert.deepEqual(terminalBody({ remote: remoteTerminalScope(spaceList, machines, null), active }), { body: "main" });
});

test("Remember the remote machine if its active space vanishes and forget it after a local selection", (t) => {
  const repository = new Map();
  t.after(() => { delete globalThis.sessionStorage; });
  globalThis.sessionStorage = {
    getItem: (k) => repository.get(k) ?? null,
    setItem: (k, v) => repository.set(k, v),
    removeItem: (k) => repository.delete(k),
  };
  let snapshot = spaceList;
  let state = machines;
  const bodies = [];
  Object.assign(mock, {
    spaces: () => snapshot, currentSpaces: () => snapshot, machines: () => state, selectedProject: () => null, listState: () => "ready",
    selectBody: (body) => bodies.push(body),
  });
  const watcher = new Watcher();
  watcher.apply();
  watcher.sync();
  snapshot = [local];
  state = [];
  watcher.apply();
  assert.deepEqual([...repository.values()], ["remote"]);
  watcher.sync();
  snapshot = [{ ...local, active: true }];
  watcher.apply();
  watcher.sync();
  assert.equal(repository.size, 0);
  assert.deepEqual(bodies, ["main", "empty-terminal", "main"]);
});
