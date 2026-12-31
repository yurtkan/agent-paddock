import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { spaceFolder } from "../agent-paddock/mods/agent-paddock/core/space-folder.js";

test("Use the deepest candidate without treating home as the project root", () => {
  const home = "/home";
  const folder = "/former-project";
  const select = (cwd, root, saved = []) => spaceFolder({ cwd, root, saved, home, folder, platform: "macos" });
  assert.equal(select(null), folder);
  assert.equal(select("/home", "/home", [home]), home);
  assert.equal(select("/home/trial", "/home", [home]), "/home/trial");
  assert.equal(select("/a/bc", null, ["/a/b"]), "/a/bc");
  assert.equal(select("/a/bc", null, ["/"]), "/");
  assert.equal(select("/a/dis/ic/src", "/a/dis/ic", ["/a/dis"]), "/a/dis/ic");
  assert.equal(select("/a/dis/ic/src", "/a/dis", ["/a/dis/ic", "/a"]), "/a/dis/ic");
  assert.equal(select("/link/src", "/actual/repo", ["/link"]), "/actual/repo");
  assert.equal(spaceFolder({ cwd: "C:\\Home\\Project\\src", folder, saved: ["c:/home", "c:/home/project/"], home: "c:/HOME", platform: "windows" }), "c:/home/project/");
});

const mock = globalThis.spaceFolderMock = {};
const moduleSource = (content) => "data:text/javascript," + encodeURIComponent(content);
const herdr = moduleSource(["checking", "home", "exec", "spaces", "panes", "shared", "setShared", "window", "readTextFile",
  "machines", "run", "agents", "layout", "openOverlay", "closeOverlay", "terminals", "settings", "appHome", "writeTextFile",
  "hc", "watchFolder", "notify"].map((name) => `export const ${name} = (...a) => globalThis.spaceFolderMock.${name}(...a);`).join("\n"));
registerHooks({
  resolve(name, context, next) {
    if (name === "herdr") return { url: herdr, shortCircuit: true };
    if (name.endsWith("/theme.js") || name === "./theme.js") return {
      url: moduleSource("export const METRICS = {}, THEME = 'theme';"), shortCircuit: true,
    };
    return next(name, context);
  },
});

const { default: Watcher } = await import("../agent-paddock/mods/agent-paddock/screens/watcher.js");
const { currentSpaces, localSpaces, findProject } = await import("../agent-paddock/mods/agent-paddock/shared/project.js");

test("Adopt the discovered Git root and ignore brief folder visits", async (t) => {
  let now = 0;
  let check = true;
  t.mock.method(Date, "now", () => now);
  const sessionProperty = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  t.after(() => {
    if (sessionProperty) Object.defineProperty(globalThis, "sessionStorage", sessionProperty);
    else delete globalThis.sessionStorage;
  });
  const session = new Map();
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: {
    getItem: (k) => session.get(k) ?? null, setItem: (k, v) => session.set(k, v), removeItem: (k) => session.delete(k),
  } });
  const space = { id: "s", folder: "/former-project", branch: "previous", active: true, tabs: [{ id: "first" }, { id: "secondary" }] };
  const remote = { id: "u", folder: "/remote", machine: "server", tabs: [] };
  const pane = { tab: "first", terminal: "first-terminal", cwd: "/former-project", branch: "sky" };
  const repository = new Map([["agent-paddock.projects", ["/manual"]], ["agent-paddock.project", "/former-project"]]);
  const lookups = [];
  const writes = [];
  let delayed;
  Object.assign(mock, {
    checking: () => check, home: () => "/home", spaces: () => [space, remote],
    panes: () => [{ tab: "first", terminal: null }, pane, { tab: "secondary", terminal: "another", cwd: "/wrong" }],
    shared: (k) => repository.get(k),
    setShared: (k, v) => { repository.set(k, v); writes.push(k); },
    window: () => ({ platform: "macos" }), machines: () => [], layout: () => null, run: () => {},
    readTextFile: async (path) => path === "/new-project/.herdr/board.json" ? "{}" : null,
    exec: async (command, args, { timeout }) => {
      assert.equal(command, "env");
      assert.equal(timeout, 3000);
      assert.deepEqual(args.slice(-2), ["rev-parse", "--show-toplevel"]);
      const cwd = args.at(-3);
      lookups.push(cwd);
      if (cwd === "/new-project/src") return new Promise((parse) => { delayed = parse; });
      return { code: 0, stdout: cwd, stderr: "" };
    },
  });
  const watcher = new Watcher();
  const tick = async (time) => {
    now = time;
    watcher.tick();
    await new Promise(setImmediate);
  };
  await tick(0);
  assert.deepEqual(lookups, []);
  check = false;
  await tick(0);
  assert.equal(localSpaces()[0].branch, "sky");
  const writing = writes.length;
  await tick(1000);
  assert.equal(writes.length, writing);
  pane.cwd = "/tmp";
  await tick(2000);
  pane.cwd = "/former-project";
  await tick(4000);
  assert.equal(localSpaces()[0].folder, "/former-project");
  assert.deepEqual(repository.get("agent-paddock.projects"), ["/manual"]);

  pane.cwd = "/new-project/src";
  pane.branch = "c1";
  await tick(5000);
  await tick(10000);
  assert.equal(localSpaces()[0].folder, "/former-project");
  delayed({ code: 0, stdout: "/new-project\n" });
  await new Promise(setImmediate);
  await tick(11000);
  assert.deepEqual(findProject("/new-project").spaceList, ["s"]);
  assert.equal(localSpaces()[0].branch, "c1");
  assert.equal(repository.get("agent-paddock.project"), "/new-project");
  assert.deepEqual(repository.get("agent-paddock.projects"), ["/manual", "/new-project"]);
  assert.equal(space.folder, "/former-project");
  assert.equal(currentSpaces()[1], remote);

  repository.set("agent-paddock.project", null);
  pane.cwd = "/home";
  await tick(12000);
  await tick(17000);
  assert.equal(localSpaces()[0].folder, "/home");
  assert.equal(repository.get("agent-paddock.project"), null);
  assert.deepEqual(repository.get("agent-paddock.projects"), ["/manual", "/new-project"]);
  assert.deepEqual(lookups, ["/former-project", "/tmp", "/new-project/src", "/home"]);
});

test("Retry Git discovery after failure and try the macOS system Git binary", async (t) => {
  let now = 0;
  t.mock.method(Date, "now", () => now);
  const commands = [];
  Object.assign(mock, {
    checking: () => false,
    exec: async (command) => {
      commands.push(command);
      if (now === 0) throw new Error("timeout");
      if (command === "env") return { code: 127, stdout: "" };
      return { code: 0, stdout: "/project\n" };
    },
  });
  const watcher = new Watcher();
  watcher.probeRoot("/project/src", "/project/src", "macos", now);
  watcher.probeRoot("/project/src", "/project/src", "macos", now);
  await new Promise(setImmediate);
  assert.equal(watcher.roots.get("/project/src").root, null);
  now = 4999;
  watcher.probeRoot("/project/src", "/project/src", "macos", now);
  assert.deepEqual(commands, ["env"]);
  now = 5000;
  watcher.probeRoot("/project/src", "/project/src", "macos", now);
  await new Promise(setImmediate);
  assert.deepEqual(commands, ["env", "env", "/usr/bin/git"]);
  assert.equal(watcher.roots.get("/project/src").root, "/project");
});
