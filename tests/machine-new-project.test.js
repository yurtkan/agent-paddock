import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

const mock = globalThis.paddockMachineMock = {};
const moduleSource = (content) => "data:text/javascript," + encodeURIComponent(content);
const redirect = (names) => moduleSource(names.map((name) =>
  `export const ${name} = (...a) => globalThis.paddockMachineMock.${name}(...a);`).join("\n"));
const project = redirect(["pathKey", "goToScreen", "menuWidth", "projects", "selectProject", "selectedProject",
  "folderLabel", "platform", "newIdentity"]);
const modules = {
  herdr: redirect(["hc", "readTextFile", "openOverlay", "run", "settings", "shared", "setShared", "spaces",
    "exec", "home", "notify", "pickFolder", "closeOverlay", "checking", "writeTextFile"]),
  "gpui-kit": moduleSource("export const div = null;"),
  "gpui-base": moduleSource("export const h_flex = null, v_flex = null, Button = null, InputState = null, Input = null;"),
  "./project.js": project,
  "../shared/project.js": project,
  "./quota.js": moduleSource("export const runNode = null;"),
  "../shared/theme.js": moduleSource("export const color = null, METRICS = {};"),
  "./theme.js": moduleSource("export const METRICS = {};"),
  "../shared/components.js": moduleSource("export const button = null, key = null, heading = null, icon = null, message = null, skeleton = null, glassWindow = null, glassArea = null, pill = () => 8, radius = () => 8;"),
  "./watcher.js": moduleSource("export const activeStates = [\"request\", \"running\", \"opening\"];"),
};

registerHooks({
  resolve: (name, context, next) => (Object.hasOwn(modules, name)
    ? { url: modules[name], shortCircuit: true } : next(name, context)),
});

const { openMachineMenu, selectMachine } = await import("../agent-paddock/mods/agent-paddock/shared/settings.js");
const { default: NewProject } = await import("../agent-paddock/mods/agent-paddock/screens/new-project.js");

test("The machine menu omits temporary entries and opens above the button at the current zoom", async (t) => {
  const previousWindow = globalThis.window;
  const opening = [];
  let operation;
  globalThis.window = { viewport_size: () => ({ width: 1400, height: 900 }) };
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  });
  Object.assign(mock, {
    hc: async (args) => {
      assert.deepEqual(args, ["machine", "ls", "--json"]);
      return { code: 0, stdout: JSON.stringify({ machines: [
        { name: "temporary", temporary: true }, { name: "s2" }, { name: "s1" }, { name: "s1" },
      ] }) };
    },
    settings: () => ({ zoom: 1.5 }),
    openOverlay: (p) => opening.push(p),
  });
  const cx = { spawn: (f) => { operation = f(); } };
  openMachineMenu(cx);
  await operation;
  assert.deepEqual(opening[0].props.names, [null, "s1", "s2"]);
  assert.equal(opening[0].width, 220);
  assert.equal(opening[0].height, 187);
  assert.deepEqual(opening[0].at, { x: 30, y: 900 - (60 + 187) * 1.5 });

  mock.hc = async () => ({ code: 0, stdout: JSON.stringify({ machines: Array.from({ length: 20 }, (_, i) => ({ name: `s${i}` })) }) });
  openMachineMenu(cx);
  await operation;
  assert.equal(opening[1].height, 320);
});

test("Machine selection prefers the active space or switches to a new one", () => {
  const calls = [];
  Object.assign(mock, {
    selectedProject: () => ({ spaceList: ["local"] }),
    selectProject: (path) => calls.push(["project", path]),
    spaces: () => [
      { id: "s1/b", machine: "s1" }, { id: "s1/a", machine: "s1", active: true }, { id: "local", machine: null },
    ],
    run: (name, arg) => calls.push([name, arg]),
    goToScreen: (screen) => calls.push(["screen", screen]),
  });
  selectMachine("s1");
  selectMachine("s2");
  selectMachine(null);
  assert.deepEqual(calls, [
    ["project", null], ["space.select", { id: "s1/a" }], ["screen", "terminal"],
    ["project", null], ["space.new", { machine: "s2" }], ["screen", "terminal"],
    ["space.select", { id: "local" }], ["screen", "terminal"],
  ]);
});

function projectWindow(t) {
  const session = new Map();
  const sharing = new Map();
  const written = [];
  let defer;
  let operation;
  globalThis.sessionStorage = {
    getItem: (k) => session.get(k) ?? null,
    setItem: (k, v) => session.set(k, v),
    removeItem: (k) => session.delete(k),
  };
  t.after(() => { delete globalThis.sessionStorage; });
  Object.assign(mock, {
    exec: () => new Promise((finish) => { defer = finish; }),
    home: () => "/home",
    platform: () => "darwin",
    pathKey: (path) => path,
    shared: (k) => sharing.get(k),
    setShared: (k, v) => sharing.set(k, v),
    newIdentity: () => 7,
    checking: () => false,
    readTextFile: async () => null,
    writeTextFile: async (path) => written.push(path),
  });
  const p = new NewProject(null, { overlay: "y1" });
  p.path = { value: () => "/first" };
  p.name = { value: () => "First project" };
  p.address = { value: () => "https://github.com/a/b" };
  p.target = { value: () => "/second" };
  p.folder = p.target;
  const cx = { spawn: (f) => { operation = f(cx); }, notify() {} };
  return { p, cx, sharing, written, parse: async (code) => { defer({ code }); await operation; } };
}

test("Folder preparation captures the submitted values and blocks a second request", async (t) => {
  const { p, cx, sharing, written, parse } = projectWindow(t);
  p.add(cx);
  p.path = { value: () => "/changed" };
  p.name = { value: () => "Changed" };
  p.board = false;
  p.download(cx);
  p.create(cx);
  const other = new NewProject(null, { overlay: "y2" });
  other.folder = p.folder;
  other.create(cx);
  assert.equal(sharing.has("agent-paddock.download"), false);
  await parse(0);
  assert.deepEqual(written, ["/first/.herdr/board.json"]);
  assert.deepEqual(sharing.get("agent-paddock.names"), { "/first": "First project" });
  assert.deepEqual(sharing.get("agent-paddock.download"), {
    kind: "folder", address: "", target: "/first", ready: true, identity: 7, state: "requested", error: null,
  });
});

test("A late result from closed preparation cannot overwrite a new project request", async (t) => {
  const { p, cx, sharing, written, parse } = projectWindow(t);
  p.add(cx);
  p.close();
  p.create(cx);
  await parse(0);
  assert.deepEqual(written, []);
  assert.equal(sharing.has("agent-paddock.names"), false);
  assert.equal(sharing.get("agent-paddock.download").target, "/second");
});
