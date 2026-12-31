import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { runInstaller, claudeNode, herdrCandidates, herdrCommands, paths } from "../installer/install.mjs";
import { themeLayout } from "../agent-paddock/mods/agent-paddock/core/themes.js";

const installer = new URL("../installer/install.mjs", import.meta.url);
const repository = fileURLToPath(new URL("../", import.meta.url));
const layoutFile = "layouts/agent-paddock.json";
const scriptFile = "mods/agent-paddock/tools/claude-status.mjs";

function demoPackage(root) {
  const packageRoot = nodePath.join(root, "sample package");
  const files = {
    [layoutFile]: '{"id":"root","type":"row","title":"Agent Paddock"}\n',
    "mods/agent-paddock/mod.json": '{"name":"Agent Paddock"}\n',
    "mods/agent-paddock/keys.json": JSON.stringify({
      "layout:agent-paddock": { "cmd-k": "agent-paddock.search", "ctrl-shift-k": "agent-paddock.search" },
      "mod:agent-paddock": { "ctrl-k": "agent-paddock.search" },
    }),
    [scriptFile]: "process.stdout.write('Sample status line\\n');\n",
  };
  for (const [relative, content] of Object.entries(files)) {
    const file = nodePath.join(packageRoot, relative);
    fs.mkdirSync(nodePath.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  return packageRoot;
}

function setup(t) {
  const root = fs.mkdtempSync(nodePath.join(fs.realpathSync(tmpdir()), "agent-paddock Caf\u00e9 "));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const packageRoot = demoPackage(root);
  const env = {
    ...process.env,
    HOME: nodePath.join(root, "home"),
    USERPROFILE: nodePath.join(root, "home"),
    APPDATA: nodePath.join(root, "roaming"),
    LOCALAPPDATA: nodePath.join(root, "local"),
    HERDR_APP_HOME: nodePath.join(root, "Herdr settings"),
    XDG_CONFIG_HOME: nodePath.join(root, "xdg"),
  };
  const position = paths(env);
  const layoutData = nodePath.join(position.app, layoutFile);
  const manifest = nodePath.join(position.app, ".agent-paddock-install.json");
  const script = nodePath.join(position.app, scriptFile);
  const output = [];
  let active = "terminals";
  const herdr = { readLayout: () => active, select(name) { active = name; } };
  function work(option = {}) {
    runInstaller(option, { position, packageRoot, herdr, print: (text) => output.push(text) });
  }
  function writeSettings(text) {
    fs.mkdirSync(nodePath.dirname(position.claude), { recursive: true });
    fs.writeFileSync(position.claude, text);
  }
  return {
    root, env, position, packageRoot, layoutData, manifest, script, output, herdr, work, writeSettings,
    readSettings: () => JSON.parse(fs.readFileSync(position.claude, "utf8")),
    readRecord: () => JSON.parse(fs.readFileSync(manifest, "utf8")),
  };
}

test("Herdr path resolution uses the same precedence on Windows and Unix", () => {
  const w = { USERPROFILE: "C:\\Caf\u00e9 Home", APPDATA: "C:\\Caf\u00e9 Home\\Roaming" };
  assert.deepEqual(paths(w, "win32"), {
    app: "C:\\Caf\u00e9 Home\\.config\\herdr-app",
    claude: "C:\\Caf\u00e9 Home\\.claude\\settings.json",
  });
  assert.equal(paths({ ...w, XDG_CONFIG_HOME: "D:\\Settings" }, "win32").app, "D:\\Settings\\herdr-app");
  assert.equal(paths({ ...w, HERDR_APP_HOME: "D:\\D\u00e9mo" }, "win32").app, "D:\\D\u00e9mo");
  assert.equal(paths({ HOME: "/temporary/Caf\u00e9" }, "darwin").app, "/temporary/Caf\u00e9/.config/herdr-app");
});

test("First install writes files and digests and makes Claude setup optional", (t) => {
  const o = setup(t);
  o.work();
  assert.equal(o.herdr.readLayout(), "agent-paddock");
  assert.equal(o.readRecord().previousLayout, "terminals");
  assert.equal(fs.existsSync(o.position.claude), false);
  assert.deepEqual(fs.readFileSync(o.script), fs.readFileSync(nodePath.join(o.packageRoot, scriptFile)));
  assert.equal(fs.lstatSync(o.script).isSymbolicLink(), false);
  assert.match(o.readRecord().files["layouts/agent-paddock.json"].digest, /^[a-f\d]{64}$/);
});

test("Reinstall updates files and uninstall restores the original conflicting file", (t) => {
  const o = setup(t);
  fs.mkdirSync(nodePath.dirname(o.layoutData), { recursive: true });
  fs.writeFileSync(o.layoutData, "preexisting");
  o.work({ quota: true });
  const first = o.readRecord();
  assert.equal(fs.readFileSync(nodePath.join(o.position.app, first.files["layouts/agent-paddock.json"].backup), "utf8"), "preexisting");
  assert.equal(o.readSettings().statusLine.type, "command");
  assert.ok((o.readSettings().statusLine.command.includes(o.script.replaceAll("\\", "/")) ||
    Buffer.from(o.readSettings().statusLine.command.split(" ").at(-1), "base64").toString("utf16le")
      .replaceAll("\\", "/").includes(o.script.replaceAll("\\", "/"))));
  // Simulate the previous version's file and digest.
  const file = "previous Agent Paddock version";
  fs.writeFileSync(o.layoutData, file);
  first.files["layouts/agent-paddock.json"].digest = createHash("sha256").update(file).digest("hex");
  fs.writeFileSync(o.manifest, JSON.stringify(first));
  o.work();
  assert.deepEqual(fs.readFileSync(o.layoutData), fs.readFileSync(nodePath.join(o.packageRoot, layoutFile)));
  assert.equal(o.readRecord().files["layouts/agent-paddock.json"].backup, first.files["layouts/agent-paddock.json"].backup);
  o.work({ uninstall: true });
  assert.equal(o.herdr.readLayout(), "terminals");
  assert.equal(fs.readFileSync(o.layoutData, "utf8"), "preexisting");
  for (const path of [o.script, o.position.claude, o.manifest]) assert.equal(fs.existsSync(path), false);
});

function regularEnv(t) {
  const o = setup(t);
  const packageLayout = nodePath.join(o.packageRoot, layoutFile);
  fs.writeFileSync(packageLayout, JSON.stringify({
    id: "root", type: "row", ui_font: "Geist", font_size: 13.5, terminal_line_height: 1.23, resizable: false,
    children: [
      { id: "screens", type: "stack", active: "overview", children: [
        { id: "overview", type: "block", content: { mod: "agent-paddock", props: { active: "custom", size: { px: 24 }, font_size: 14 } } },
        { id: "office", type: "block" },
      ] },
      { id: "main", type: "block", size: { px: 200 }, content: { tab: "active", pane: { lone: false, focus_lone: false } } },
    ],
  }));
  return { ...o, packageLayout };
}

function readLayout(path) {
  return JSON.parse(fs.readFileSync(path, "utf8"));
}

// Simulate the theme colors, active selections and key order written by Herdr.
function writeThemed(o) {
  const layoutData = themeLayout(readLayout(o.layoutData), { theme: "forest", surface: "glass", accent: "#f0a6c8" });
  const { children, ...root } = layoutData;
  children[0].active = "office";
  children[1].hidden = true;
  children[1].size = { px: 245 };
  delete children[1].content.pane.lone;
  fs.writeFileSync(o.layoutData, JSON.stringify({ children, ...root, terminal_line_height: Math.fround(root.terminal_line_height) }));
}

test("A changed theme allows update and uninstall", (t) => {
  for (const beforehand of [false, true]) {
    const o = regularEnv(t);
    if (beforehand) {
      fs.mkdirSync(nodePath.dirname(o.layoutData), { recursive: true });
      fs.writeFileSync(o.layoutData, "preexisting");
    }
    o.work();
    const first = o.readRecord().files[layoutFile];
    writeThemed(o);
    const themed = fs.readFileSync(o.layoutData);
    o.work();
    assert.deepEqual(fs.readFileSync(o.layoutData), fs.readFileSync(o.packageLayout));
    assert.equal(o.readRecord().files[layoutFile].backup, first.backup);
    const backups = nodePath.join(o.position.app, ".agent-paddock-backups");
    assert.ok(fs.readdirSync(backups).some((name) => fs.readFileSync(nodePath.join(backups, name, layoutFile)).equals(themed)));
    writeThemed(o);
    o.work({ uninstall: true });
    if (beforehand) assert.equal(fs.readFileSync(o.layoutData, "utf8"), "preexisting");
    else assert.equal(fs.existsSync(o.layoutData), false);
  }
});

test("Update backs up manual edits and uninstall leaves them in place", (t) => {
  const changes = {
    "root font": (d) => { d.ui_font = "Menlo"; },
    "root font size": (d) => { d.font_size = 15; },
    "resizing": (d) => { delete d.resizable; },
    "custom color": (d) => { d.colors.accent = "#ab7831"; },
    "node background": (d) => { d.children[0].children[1].background = "#123456"; },
    "user-added node": (d) => { d.children.push({ id: "custom", type: "block" }); },
    "root size": (d) => { d.size = { px: 80 }; },
    "active value outside a stack": (d) => { d.children[1].active = "office"; },
    "invalid stack selection": (d) => { d.children[0].active = "missing"; },
    "size added to stack child": (d) => { d.children[0].children[1].size = { px: 60 }; },
    "size in mod props": (d) => { d.children[0].children[0].content.props.size = { px: 100 }; },
    "another pane option": (d) => { delete d.children[1].content.pane.focus_lone; },
    "small but real line-height change": (d) => { d.terminal_line_height = 1.23001; },
  };
  for (const [name, change] of Object.entries(changes)) {
    const o = regularEnv(t);
    o.work();
    writeThemed(o);
    const d = readLayout(o.layoutData);
    change(d);
    const editing = JSON.stringify(d);
    fs.writeFileSync(o.layoutData, editing);
    o.work();
    const { backup } = o.readRecord().files[layoutFile];
    assert.ok(backup, name);
    assert.equal(fs.readFileSync(nodePath.join(o.position.app, backup), "utf8"), editing, name);
    assert.deepEqual(fs.readFileSync(o.layoutData), fs.readFileSync(o.packageLayout), name);

    fs.writeFileSync(o.layoutData, editing);
    o.work({ uninstall: true });
    assert.equal(fs.readFileSync(o.layoutData, "utf8"), editing, name);
  }
});

test("Herdr f32 output and default lone pane fields preserve managed layout ownership", (t) => {
  const o = regularEnv(t);
  o.work();
  const d = readLayout(o.layoutData);
  d.terminal_line_height = 1.2300000190734863;
  delete d.children[1].content.pane.lone;
  fs.writeFileSync(o.layoutData, JSON.stringify(d));
  o.work({ uninstall: true });
  assert.equal(fs.existsSync(o.layoutData), false);
});

test("The previous package layout verifies its themed copy", (t) => {
  for (const uninstall of [false, true]) {
    const o = regularEnv(t);
    o.work();
    writeThemed(o);
    const next = readLayout(o.packageLayout);
    next.children.push({ id: "next", type: "block" });
    fs.writeFileSync(o.packageLayout, JSON.stringify(next));
    o.work({ uninstall });
    if (uninstall) assert.equal(fs.existsSync(o.layoutData), false);
    else {
      assert.equal(o.readRecord().files[layoutFile].backup, null);
      assert.deepEqual(readLayout(o.layoutData), next);
    }
  }
});

test("A matching package digest is required when the saved package layout is absent", (t) => {
  for (const packageChanged of [false, true]) {
    const o = regularEnv(t);
    o.work();
    writeThemed(o);
    const themed = fs.readFileSync(o.layoutData);
    const record = o.readRecord();
    delete record.files[layoutFile].packageLayout;
    fs.writeFileSync(o.manifest, JSON.stringify(record));
    if (packageChanged) fs.appendFileSync(o.packageLayout, "\n");
    o.work({ uninstall: true });
    if (packageChanged) assert.deepEqual(fs.readFileSync(o.layoutData), themed);
    else assert.equal(fs.existsSync(o.layoutData), false);
  }
});

test("Foreign statusLine and invalid Claude JSON are preserved byte for byte", (t) => {
  const o = setup(t);
  for (const setting of ['{"statusLine": {"type":"command","command":"node other.mjs"}}', '{"invalid"']) {
    o.writeSettings(setting);
    o.work({ quota: true });
    assert.equal(fs.readFileSync(o.position.claude, "utf8"), setting);
  }
  assert.match(o.output.join("\n"), /is already set[\s\S]*invalid JSON/);
});

test("Move the previous repository statusLine and preserve other settings", (t) => {
  for (const folder of ["package", "agent-paddock"]) {
    const o = setup(t);
    const script = nodePath.join(repository, folder, "mods/agent-paddock/tools/claude-status.mjs");
    const previous = { type: "command", command: `node "${script}"`, padding: 2 };
    o.writeSettings(JSON.stringify({ statusLine: previous, model: "sonnet" }));
    o.work({ quota: true });
    const setting = o.readSettings();
    assert.notEqual(setting.statusLine.command, previous.command);
    assert.equal(setting.statusLine.padding, 2);
    setting.model = "opus";
    o.writeSettings(JSON.stringify(setting));
    o.work({ uninstall: true });
    assert.deepEqual(o.readSettings(), { statusLine: previous, model: "opus" });
  }
});

test("Uninstall preserves user-edited files and statusLine", (t) => {
  const o = setup(t);
  o.work({ quota: true });
  fs.writeFileSync(o.layoutData, "user layout");
  o.writeSettings('{"statusLine":null}');
  o.herdr.select("main");
  o.work({ uninstall: true });
  assert.equal(fs.readFileSync(o.layoutData, "utf8"), "user layout");
  assert.deepEqual(o.readSettings(), { statusLine: null });
  assert.equal(o.herdr.readLayout(), "main");
  assert.match(o.output.join("\n"), /Changed file kept/);
});

test("Dry run leaves files and the active layout untouched", (t) => {
  const o = setup(t);
  o.work({ trial: true, quota: true });
  assert.equal(o.herdr.readLayout(), "terminals");
  assert.deepEqual(fs.readdirSync(o.root), [nodePath.basename(o.packageRoot)]);
  assert.match(o.output.join("\n"), /Dry run · Will copy[\s\S]*Will set Claude statusLine/);
});

test("A layout switch failure restores the prior files and Claude settings", (t) => {
  const o = setup(t);
  fs.mkdirSync(nodePath.dirname(o.layoutData), { recursive: true });
  fs.writeFileSync(o.layoutData, "old file");
  o.writeSettings('{"model":"opus"}');
  o.herdr.select = () => {
    assert.ok(fs.existsSync(o.script));
    assert.ok(o.readSettings().statusLine);
    throw new Error("Simulated error");
  };
  assert.throws(() => o.work({ quota: true }), /Simulated error[\s\S]*The operation was rolled back/);
  assert.equal(fs.readFileSync(o.layoutData, "utf8"), "old file");
  assert.equal(fs.readFileSync(o.position.claude, "utf8"), '{"model":"opus"}');
  assert.deepEqual(fs.readdirSync(o.position.app), ["layouts"]);
});

test("Rerunning after interruption rolls back the incomplete operation", (t) => {
  const o = setup(t);
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", `
    import { runInstaller } from ${JSON.stringify(installer.href)};
    runInstaller({ quota: true }, {
      packageRoot: ${JSON.stringify(o.packageRoot)},
      herdr: { readLayout: () => "main", select: () => process.exit(71) },
      print() {},
    });
  `], { env: o.env, encoding: "utf8" });
  assert.equal(result.status, 71, result.stderr);
  assert.ok(fs.existsSync(o.script));
  o.work();
  assert.ok(fs.existsSync(o.script));
  assert.equal(fs.existsSync(o.position.claude), false);
  assert.match(o.output.join("\n"), /The unfinished operation was rolled back/);
});

// Put a failing Herdr stub on PATH.
function commandRow(o, ...args) {
  const bin = nodePath.join(o.root, "fake");
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(nodePath.join(bin, "herdr-app"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  return spawnSync(process.execPath, [fileURLToPath(installer), ...args],
    { env: { ...o.env, PATH: bin }, encoding: "utf8" });
}

test("Incomplete uninstall and rollback exit with status 1", { skip: process.platform === "win32" }, (t) => {
  const uninstall = setup(t);
  uninstall.work({ quota: true });
  uninstall.writeSettings("{invalid");
  const partialUninstall = commandRow(uninstall, "uninstall");
  assert.match(partialUninstall.stdout, /Uninstall partly finished/);
  assert.equal(partialUninstall.status, 1, partialUninstall.stderr);

  const undo = setup(t);
  const cut = spawnSync(process.execPath, ["--input-type=module", "-e", `
    import { runInstaller } from ${JSON.stringify(installer.href)};
    runInstaller({}, {
      packageRoot: ${JSON.stringify(undo.packageRoot)},
      herdr: { readLayout: () => "main", select: () => process.exit(71) },
      print() {},
    });
  `], { env: undo.env, encoding: "utf8" });
  assert.equal(cut.status, 71, cut.stderr);
  fs.writeFileSync(undo.layoutData, "changed later");
  const partialBack = commandRow(undo, "uninstall");
  assert.match(partialBack.stdout, /The other steps were rolled back/);
  assert.equal(partialBack.status, 1, partialBack.stderr);

  const full = setup(t);
  full.work();
  const succeeded = commandRow(full, "uninstall");
  assert.equal(succeeded.status, 0, succeeded.stderr);
});

test("Symlinks cannot redirect file changes", { skip: process.platform === "win32" }, (t) => {
  const o = setup(t);
  const outsideFolder = nodePath.join(o.root, "protected");
  fs.mkdirSync(outsideFolder);
  fs.mkdirSync(o.position.app);
  fs.symlinkSync(outsideFolder, nodePath.join(o.position.app, "mods"));
  assert.throws(() => o.work(), /Symbolic links are not allowed/);
  assert.deepEqual(fs.readdirSync(outsideFolder), []);
  assert.equal(fs.existsSync(o.layoutData), false);
});

test("Shell wrappers install and uninstall the package in a temporary environment", { skip: process.platform === "win32" }, (t) => {
  const o = setup(t);
  const bin = nodePath.join(o.root, "Temporary tools");
  const project = nodePath.join(o.root, "Agent Paddock source");
  fs.mkdirSync(bin);
  fs.mkdirSync(project);
  for (const name of ["installer", "agent-paddock", "install.sh", "uninstall.sh"]) fs.cpSync(nodePath.join(repository, name), nodePath.join(project, name), { recursive: true });
  const hidden = nodePath.join(project, "agent-paddock/mods/agent-paddock/.hidden");
  fs.mkdirSync(hidden);
  fs.writeFileSync(nodePath.join(hidden, "file.js"), "hidden");
  fs.writeFileSync(nodePath.join(hidden, "../.DS_Store"), "hidden");
  const herdr = nodePath.join(o.env.HOME, ".local", "bin", "herdr-app");
  fs.mkdirSync(nodePath.dirname(herdr), { recursive: true });
  fs.writeFileSync(herdr, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  const env = { ...o.env, PATH: [bin, nodePath.dirname(process.execPath), "/usr/bin", "/bin"].join(nodePath.delimiter) };
  const run = (folder, name, ...args) => {
    const result = spawnSync("/bin/sh", [nodePath.join(folder, name), ...args], { env, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  };
  assert.match(run(project, "install.sh", "--dry-run"), /Dry run · Will copy/);
  assert.equal(fs.existsSync(o.position.app), false);
  // Reject an unknown flag.
  assert.match(run(project, "install.sh", "--dry-run", "--claude-usage"), /Dry run · Will set Claude statusLine/);
  assert.equal(fs.existsSync(o.position.app), false);
  const unknown = spawnSync("/bin/sh", [nodePath.join(project, "uninstall.sh"), "--claude-usage"], { env, encoding: "utf8" });
  assert.match(unknown.stderr, /Usage: install/);
  const output = run(project, "install.sh", "--claude-usage");
  assert.ok(output.includes(`'${herdr}' do layout.switch --name agent-paddock`));
  const shortcut = process.platform === "darwin" ? "Cmd+Shift+L" : "Ctrl+Shift+L";
  assert.ok(output.includes(`Open Herdr and press ${shortcut} to switch to the Agent Paddock layout.`));
  assert.equal(fs.existsSync(nodePath.join(o.position.app, "mods/agent-paddock/.hidden")), false);
  assert.equal(fs.existsSync(nodePath.join(o.position.app, "mods/agent-paddock/.DS_Store")), false);
  const next = nodePath.join(o.root, "Moved source");
  fs.renameSync(project, next);
  const row = spawnSync("/bin/sh", ["-c", o.readSettings().statusLine.command], {
    env, input: '{"model":{"display_name":"Sonnet"}}', encoding: "utf8",
  });
  assert.equal(row.status, 0, row.stderr);
  assert.equal(row.stdout.trim(), "Sonnet · Context —");
  run(next, "uninstall.sh");
  assert.equal(fs.existsSync(o.script), false);
  assert.equal(fs.existsSync(nodePath.join(o.position.app, "mods/agent-paddock")), false);
});

test("Uninstall restores the previously active layout of the same name", (t) => {
  const o = setup(t);
  fs.mkdirSync(nodePath.dirname(o.layoutData), { recursive: true });
  fs.writeFileSync(o.layoutData, "previous Agent Paddock layout");
  o.herdr.select("agent-paddock");
  o.work();
  o.work({ uninstall: true });
  assert.equal(o.herdr.readLayout(), "agent-paddock");
  assert.equal(fs.readFileSync(o.layoutData, "utf8"), "previous Agent Paddock layout");
});

test("Herdr discovery prioritizes PATH, local commands and documented app locations", () => {
  assert.deepEqual(herdrCandidates({ PATH: "/temporary/bin", HOME: "/temporary/home" }, "darwin"), [
    "/temporary/bin/herdr-app", "/temporary/home/.local/bin/herdr-app",
    "/Applications/Herdr.app/Contents/MacOS/Herdr", "/temporary/home/Applications/Herdr.app/Contents/MacOS/Herdr",
  ]);
  assert.deepEqual(herdrCandidates({
    PATH: "C:\\Temporary\\Bin", USERPROFILE: "C:\\Temporary\\Ev", LOCALAPPDATA: "C:\\Temporary\\Local",
  }, "win32"), [
    "C:\\Temporary\\Bin\\herdr-app.exe", "C:\\Temporary\\Ev\\.local\\bin\\herdr-app.exe",
    "C:\\Temporary\\Local\\Programs\\herdr-app\\herdr-app.exe",
  ]);
});

test("Claude's Node command avoids pinning the resolved version directory", { skip: process.platform === "win32" }, (t) => {
  const o = setup(t);
  const versioned = nodePath.join(o.root, ".nvm/versions/node/v22.1.0/bin");
  const constant = nodePath.join(o.root, "Sabit Bin");
  fs.mkdirSync(versioned, { recursive: true });
  fs.mkdirSync(constant);
  const node = nodePath.join(versioned, "node");
  fs.writeFileSync(node, "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  fs.symlinkSync(node, nodePath.join(constant, "node"));
  assert.equal(claudeNode({ PATH: constant }), nodePath.join(constant, "node"));
  assert.equal(claudeNode({ PATH: versioned }), "node");
});

test("Claude Node lookup skips session paths and preserves stable shims", (t) => {
  const o = setup(t);
  const name = process.platform === "win32" ? "node.exe" : "node";
  function createNode(relative) {
    const folder = nodePath.join(o.root, relative);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(nodePath.join(folder, name), "", { mode: 0o755 });
    return folder;
  }
  const multishell = createNode("fnm_multishells/123_1760000000000/bin");
  assert.equal(claudeNode({ PATH: multishell }), "node");
  const custom = createNode("custom session/bin");
  assert.equal(claudeNode({ PATH: custom, FNM_MULTISHELL_PATH: nodePath.dirname(custom) }), "node");
  assert.equal(claudeNode({ PATH: custom, XDG_RUNTIME_DIR: nodePath.dirname(custom) }), "node");
  for (const relative of [".volta/bin", ".asdf/shims"]) {
    const persistent = createNode(relative);
    assert.equal(claudeNode({ PATH: persistent }), nodePath.join(persistent, name));
  }
});

test("Uninstall without Herdr removes empty directories and keeps user files", (t) => {
  const o = setup(t);
  o.work();
  const mod = nodePath.join(o.position.app, "mods/agent-paddock");
  const own = nodePath.join(mod, "user.txt");
  fs.mkdirSync(nodePath.join(mod, "empty", "bottom"), { recursive: true });
  fs.writeFileSync(own, "keep");
  runInstaller({ uninstall: true }, { position: o.position, packageRoot: o.packageRoot, herdr: null, print() {} });
  assert.deepEqual(fs.readdirSync(mod), ["user.txt"]);
  assert.equal(fs.readFileSync(own, "utf8"), "keep");
  assert.equal(fs.existsSync(o.manifest), false);
});

test("Rollback preserves later edits, restores other files and archives the record", (t) => {
  const o = setup(t);
  const mod = nodePath.join(o.position.app, "mods/agent-paddock/mod.json");
  fs.mkdirSync(nodePath.dirname(o.layoutData), { recursive: true });
  fs.mkdirSync(nodePath.dirname(mod), { recursive: true });
  fs.writeFileSync(o.layoutData, "previous layout");
  fs.writeFileSync(mod, "previous mod");
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", `
    import { runInstaller } from ${JSON.stringify(installer.href)};
    runInstaller({ quota: true }, {
      packageRoot: ${JSON.stringify(o.packageRoot)},
      herdr: { readLayout: () => "main", select: () => process.exit(71) },
      print() {},
    });
  `], { env: o.env, encoding: "utf8" });
  assert.equal(result.status, 71, result.stderr);
  const installerRecord = o.readRecord();
  fs.writeFileSync(o.layoutData, "changed later");
  o.work();
  assert.equal(fs.readFileSync(o.layoutData, "utf8"), "changed later");
  assert.equal(fs.readFileSync(mod, "utf8"), "previous mod");
  for (const [name, previous] of [[layoutFile, "previous layout"], ["mods/agent-paddock/mod.json", "previous mod"]]) {
    const backup = nodePath.join(o.position.app, installerRecord.files[name].backup);
    assert.equal(fs.readFileSync(backup, "utf8"), previous);
    assert.ok(o.output.includes(`Operation backup kept: ${backup}`));
  }
  assert.equal(fs.existsSync(o.script), false);
  assert.equal(fs.existsSync(o.manifest), false);
  assert.equal(fs.existsSync(o.position.claude), false);
  const logs = fs.readdirSync(o.position.app);
  assert.equal(logs.includes(".agent-paddock-operation.json"), false);
  assert.ok(logs.some((name) => /^\.agent-paddock-operation-\d{8}T\d{9}Z-.*\.json$/.test(name)));
  assert.match(o.output.join("\n"), /The file changed later/);
  o.work({ uninstall: true });
  assert.match(o.output.at(-1), /No Agent Paddock installation/);
});

test("Restore the previous Claude command and preserve later settings additions", (t) => {
  const o = setup(t);
  const previous = { type: "command", command: `node "${nodePath.join(repository, "agent-paddock/mods/agent-paddock/tools/claude-status.mjs")}"` };
  o.writeSettings(JSON.stringify({ statusLine: previous }));
  o.work({ quota: true });
  const setting = o.readSettings();
  setting.statusLine.padding = 3;
  o.writeSettings(JSON.stringify(setting));
  o.work({ uninstall: true });
  assert.deepEqual(o.readSettings(), { statusLine: { ...previous, padding: 3 } });
});

test("Uninstall keeps the script and record if Claude settings cannot be read", (t) => {
  for (const isFolder of [false, true]) {
    const o = setup(t);
    o.work({ quota: true });
    const previous = fs.readFileSync(o.position.claude);
    if (isFolder) {
      fs.unlinkSync(o.position.claude);
      fs.mkdirSync(o.position.claude);
    } else o.writeSettings("{invalid");
    o.work({ uninstall: true });
    assert.equal(fs.existsSync(o.layoutData), false);
    assert.equal(fs.existsSync(o.script), true);
    assert.ok(o.readRecord().claude);
    assert.match(o.output.join("\n"), /Open the Claude settings yourself/);
    if (isFolder) fs.rmdirSync(o.position.claude);
    o.writeSettings(previous);
    o.work({ uninstall: true });
    assert.equal(fs.existsSync(o.script), false);
    assert.equal(fs.existsSync(o.manifest), false);
  }
});

test("Recent invalid locks identify the manual recovery path and stale invalid locks are reclaimed", (t) => {
  const o = setup(t);
  fs.mkdirSync(o.position.app);
  const lock = nodePath.join(o.position.app, ".agent-paddock-install.lock");
  for (const content of ["", "invalid", String(process.pid)]) {
    fs.writeFileSync(lock, content);
    assert.throws(() => o.work(), (error) => error.message.includes(lock) && error.message.includes("delete this file"));
  }
  for (const content of ["", "invalid"]) {
    fs.writeFileSync(lock, content);
    const previous = new Date(Date.now() - 11 * 60_000);
    fs.utimesSync(lock, previous, previous);
    o.work();
    assert.equal(fs.existsSync(lock), false);
  }
});

test("Install preserves existing shortcuts and uninstall removes only added ones", (t) => {
  const o = setup(t);
  fs.mkdirSync(o.position.app);
  const path = nodePath.join(o.position.app, "keys.json");
  const settingsData = {
    global: { "CMD-K": "app.palette" },
    "layout:agent-paddock": { "ctrl-h": "app.help" },
    "mod:agent-paddock": { "ctrl-k": "terminal" },
  };
  fs.writeFileSync(path, JSON.stringify(settingsData));
  o.work({ trial: true });
  assert.deepEqual(JSON.parse(fs.readFileSync(path)), settingsData);
  o.work();
  assert.match(o.output.join("\n"), /Existing keybinding kept: layout:agent-paddock \/ cmd-k/);
  const installed = JSON.parse(fs.readFileSync(path));
  assert.deepEqual(installed, {
    ...settingsData, "layout:agent-paddock": { ...settingsData["layout:agent-paddock"], "ctrl-shift-k": "agent-paddock.search" },
  });
  installed["layout:agent-paddock"]["ctrl-shift-k"] = "app.palette";
  installed.global["ctrl-p"] = "app.help";
  fs.writeFileSync(path, JSON.stringify(installed));
  o.work({ uninstall: true });
  assert.deepEqual(JSON.parse(fs.readFileSync(path)), installed);

  // The installer does not take ownership of an equivalent existing shortcut.
  const two = setup(t);
  fs.mkdirSync(two.position.app);
  const twoPaths = nodePath.join(two.position.app, "keys.json");
  const before = { "layout:agent-paddock": { "cmd-k": "agent-paddock.search" } };
  fs.writeFileSync(twoPaths, JSON.stringify(before));
  two.work();
  two.work();
  two.work({ uninstall: true });
  assert.deepEqual(JSON.parse(fs.readFileSync(twoPaths)), before);
});

test("Defer Paddock shortcuts until Herdr creates the key file", (t) => {
  const o = setup(t);
  const path = nodePath.join(o.position.app, "keys.json");
  for (const trial of [true, false]) {
    o.output.length = 0;
    o.work({ trial });
    assert.equal(fs.existsSync(path), false);
    assert.match(o.output.join("\n"), /Open Herdr once and run setup again\. There is no search shortcut for now\./);
  }
  assert.equal(o.readRecord().keyList, undefined);
  assert.equal(fs.existsSync(o.layoutData), true);

  const global = { "ctrl-shift-t": "tab.new" };
  fs.writeFileSync(path, JSON.stringify({ global }));
  o.work();
  const settingsData = JSON.parse(fs.readFileSync(path, "utf8"));
  assert.deepEqual(settingsData.global, global);
  assert.equal(settingsData["layout:agent-paddock"]["cmd-k"], "agent-paddock.search");
});

test("Uninstall removes a key file created by the previous installer", (t) => {
  const o = setup(t);
  const path = nodePath.join(o.position.app, "keys.json");
  o.work();
  const section = "layout:agent-paddock";
  const key = "cmd-k";
  const value = "agent-paddock.search";
  fs.writeFileSync(path, JSON.stringify({ [section]: { [key]: value } }));
  const record = o.readRecord();
  record.keyList = {
    added: [{ section, key, value }], newSections: [section], fileExisted: false,
  };
  fs.writeFileSync(o.manifest, JSON.stringify(record));

  o.work({ uninstall: true });
  assert.equal(fs.existsSync(path), false);
});

test("Install writes the layout digest, updates it with the package and removes it on uninstall", (t) => {
  const o = setup(t);
  const mark = nodePath.join(o.position.app, "mods/agent-paddock/package-digest.txt");
  const expected = () => createHash("sha256").update(fs.readFileSync(nodePath.join(o.packageRoot, layoutFile))).digest("hex") + "\n";
  o.work();
  assert.equal(fs.readFileSync(mark, "utf8"), expected());
  fs.writeFileSync(nodePath.join(o.packageRoot, layoutFile), '{"id":"root","type":"row","title":"New"}\n');
  o.work();
  assert.equal(fs.readFileSync(mark, "utf8"), expected());
  o.work({ uninstall: true });
  assert.equal(fs.existsSync(mark), false);
});

test("Selecting a layout runs the Herdr command", { skip: process.platform === "win32" }, (t) => {
  const root = fs.mkdtempSync(nodePath.join(tmpdir(), "agent-paddock-command-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const program = nodePath.join(root, "herdr-app");
  fs.writeFileSync(program, `#!/bin/sh
[ "$1" = status ] && echo '{"layout":"main"}' && exit 0
echo "$HERDR_APP_HOME $*" >> "$HERDR_APP_HOME/calls"
`, { mode: 0o755 });
  const herdr = herdrCommands(program, root);
  assert.equal(herdr.readLayout(), "main");
  herdr.select("agent-paddock");
  assert.equal(fs.readFileSync(nodePath.join(root, "calls"), "utf8"), `${root} do layout.switch --name agent-paddock\n`);
});
