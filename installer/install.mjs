import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import * as fs from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { homedir } from "node:os";
import nodePath from "node:path";
import { fileURLToPath } from "node:url";
import { isColorValid, THEMES, themeLayout, SURFACES } from "../agent-paddock/mods/agent-paddock/core/themes.js";

const repository = fileURLToPath(new URL("../", import.meta.url));
const modRoot = "mods/agent-paddock/";
const layoutData = "layouts/agent-paddock.json";
const stateScript = modRoot + "tools/claude-status.mjs";
const keyLabel = "keys.json";
const recordLabel = ".agent-paddock-install.json";
const backupPattern = /^\.agent-paddock-backups\/\d{8}T\d{9}Z-[a-f\d-]{36}\//;
const json = (value) => Buffer.from(JSON.stringify(value, null, 2) + "\n");
const digest = (data) => createHash("sha256").update(data).digest("hex");

const LAYOUT_TYPES = new Set(["row", "column", "stack", "block"]);
const isSizeValid = (size) => object(size) && Object.keys(size).length === 1 && (
  (Number.isFinite(size.px) && size.px >= 0) || (Number.isFinite(size.weight) && size.weight > 0)
);

// Ignore Herdr's transient selection and known default pane metadata.
function layoutSkeleton(node, parentKind = null) {
  if (!object(node) || !LAYOUT_TYPES.has(node.type)) return node;
  const copy = { ...node };
  if (Array.isArray(node.children) && node.type !== "block") {
    copy.children = node.children.map((c) => layoutSkeleton(c, node.type));
    if (node.type === "stack" && typeof node.active === "string" &&
        node.children.some((c) => c?.id === node.active)) delete copy.active;
  }
  if (parentKind !== null && typeof node.hidden === "boolean") delete copy.hidden;
  if ((parentKind === "row" || parentKind === "column") && isSizeValid(node.size)) delete copy.size;
  const content = node.content;
  if (node.type === "block" && object(content) && (Object.hasOwn(content, "tab") || Object.hasOwn(content, "agent")) &&
      object(content.pane) && content.pane.lone === false) {
    const { lone, ...pane } = content.pane;
    copy.content = { ...content, pane };
  }
  return copy;
}

function layoutMatches(existing, base) {
  // Match JSON emitted from Rust f32 without rounding nearby user-provided values.
  if (Number.isFinite(base.terminal_line_height) && existing.terminal_line_height === Math.fround(base.terminal_line_height)) {
    existing.terminal_line_height = base.terminal_line_height;
  }
  if (isDeepStrictEqual(existing, layoutSkeleton(base))) return true;

  const color = existing.colors?.accent;
  const accents = isColorValid(color) ? [null, color] : [null];
  for (const { id: theme } of THEMES) {
    for (const [surface] of SURFACES) {
      for (const accent of accents) {
        if (isDeepStrictEqual(existing, layoutSkeleton(themeLayout(base, { theme, surface, accent })))) return true;
      }
    }
  }
  return false;
}

function managedFile(name, file, previous, packageLayout) {
  if (!previous) return false;
  if (digest(file.data) === previous.digest) return true;
  if (name !== layoutData) return false;
  try {
    // A weak legacy signature cannot establish ownership. Recreate the theme only if the original package layout is available or the current package still matches the old digest.
    const packageData = typeof previous.packageLayout === "string" ? { data: Buffer.from(previous.packageLayout) } : packageLayout();
    return Boolean(packageData && digest(packageData.data) === previous.digest &&
      layoutMatches(layoutSkeleton(readObject(file)), readObject(packageData)));
  } catch {
    return false;
  }
}

function homePath(env, platform) {
  return (platform === "win32" ? env.USERPROFILE || env.HOME : env.HOME) || homedir();
}

export function paths(env = process.env, platform = process.platform) {
  const path = platform === "win32" ? nodePath.win32 : nodePath.posix;
  const home = homePath(env, platform);
  return {
    app: path.resolve(env.HERDR_APP_HOME || path.join(env.XDG_CONFIG_HOME || path.join(home, ".config"), "herdr-app")),
    claude: path.resolve(home, ".claude", "settings.json"),
  };
}

function info(path) {
  try {
    const result = fs.lstatSync(path);
    if (result.isSymbolicLink()) throw new Error(`Symbolic links are not allowed: ${path}`);
    return result;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return null;
  }
}

function validateParents(path) {
  const top = nodePath.dirname(path);
  if (top === path) return;
  validateParents(top);
  const result = info(top);
  if (result && !result.isDirectory()) throw new Error(`Expected a folder: ${top}`);
}

function read(path) {
  validateParents(path);
  const result = info(path);
  if (!result) return null;
  if (!result.isFile()) throw new Error(`Expected a file: ${path}`);
  return { data: fs.readFileSync(path), mode: result.mode & 0o777 };
}

function write(path, next, { app } = {}) {
  validateParents(path);
  info(path);
  if (!next) {
    fs.unlinkSync(path);
    return;
  }
  fs.mkdirSync(nodePath.dirname(path), { recursive: true, mode: 0o700 });
  const temporary = nodePath.join(nodePath.dirname(path), ".agent-paddock-" + randomUUID() + ".tmp");
  try {
    const fd = fs.openSync(temporary, "wx", next.mode);
    try {
      fs.writeFileSync(fd, next.data);
      // Flush settings, backups and operation records to disk. Package files can be reproduced.
      if (!app || !packagePath(nodePath.relative(app, path).split(nodePath.sep).join("/"))) fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    if (process.platform !== "win32") fs.chmodSync(temporary, next.mode);
    fs.renameSync(temporary, path);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

function readObject(file) {
  const parsed = JSON.parse(file.data.toString("utf8").replace(/^\uFEFF/, ""));
  if (!parsed || Array.isArray(parsed) || typeof parsed !== "object") throw new SyntaxError("Expected a JSON object.");
  return parsed;
}

function packageFiles(folder, prefix) {
  validateParents(folder);
  if (!info(folder)?.isDirectory()) throw new Error(`Package folder not found: ${folder}`);
  const files = [];
  for (const name of fs.readdirSync(folder).sort()) {
    if (name.startsWith(".")) continue;
    const source = nodePath.join(folder, name);
    const relative = prefix + name;
    if (info(source).isDirectory()) files.push(...packageFiles(source, relative + "/"));
    else files.push([relative, { ...read(source), mode: 0o644 }]);
  }
  return files;
}

function packagePath(name) {
  return name === layoutData || (name.startsWith(modRoot) && name.slice(modRoot.length).split("/")
    .every((component) => /^[\p{L}\p{N}_-][\p{L}\p{N}_.-]*$/u.test(component)));
}

function readRecord(file) {
  if (!file) return { version: 1, files: {}, previousLayout: null, claude: null };
  const record = readObject(file);
  if (record.version !== 1 || !record.files || Array.isArray(record.files) ||
      typeof record.files !== "object" ||
      (record.previousLayout !== null && typeof record.previousLayout !== "string") ||
      (record.claude !== null && (
        !record.claude || record.claude.installed?.type !== "command" ||
        typeof record.claude.installed.command !== "string" || typeof record.claude.path !== "string"
      ))) {
    throw new Error("Invalid Agent Paddock install record.");
  }
  for (const [name, info] of Object.entries(record.files)) {
    if (!packagePath(name) || !/^[a-f\d]{64}$/.test(info?.digest) ||
        (info.backup !== null && (typeof info.backup !== "string" ||
          !backupPattern.test(info.backup) || info.backup.replace(backupPattern, "") !== name))) {
      throw new Error(`Invalid file in the Agent Paddock install record: ${name}`);
    }
  }
  if (record.keyList !== undefined && (
    !object(record.keyList) || !Array.isArray(record.keyList.added) ||
    !Array.isArray(record.keyList.newSections) ||
    !record.keyList.newSections.every((section) => /^(layout|mod):agent-paddock$/.test(section)) ||
    !record.keyList.added.every((input) => /^(layout|mod):agent-paddock$/.test(input?.section) &&
      typeof input.key === "string" && Object.hasOwn(input, "value"))
  )) throw new Error("Invalid Agent Paddock keybinding record.");
  return record;
}

function pathCandidates(name, env, path) {
  return (env.PATH || "").split(path.delimiter).filter(Boolean)
    .map((folder) => path.resolve(folder.replace(/^"|"$/g, ""), name));
}

function executable(candidates) {
  for (const path of candidates) {
    try {
      if (!fs.statSync(path).isFile()) continue;
      fs.accessSync(path, fs.constants.X_OK);
      return path;
    } catch {
      // Try the next candidate.
    }
  }
  return null;
}

export function herdrCandidates(env, platform) {
  const path = platform === "win32" ? nodePath.win32 : nodePath.posix;
  const home = homePath(env, platform);
  const name = platform === "win32" ? "herdr-app.exe" : "herdr-app";
  const candidates = [...pathCandidates(name, env, path), path.join(home, ".local", "bin", name)];
  if (platform === "darwin") {
    const appName = "Herdr.app/Contents/MacOS/Herdr";
    candidates.push(path.join("/Applications", appName), path.join(home, "Applications", appName));
  } else if (platform === "win32" && env.LOCALAPPDATA) {
    candidates.push(path.join(env.LOCALAPPDATA, "Programs", "herdr-app", name));
  }
  return candidates;
}

export function herdrCommands(program, app) {
  const callHerdr = (...args) => spawnSync(program, args, {
    env: { ...process.env, HERDR_APP_HOME: app },
    encoding: "utf8", timeout: 2500, windowsHide: true,
  });
  return {
    program,
    readLayout() {
      if (!program) return null;
      const result = callHerdr("status");
      if (result.status !== 0) return null;
      try {
        const { layout } = JSON.parse(result.stdout);
        if (typeof layout === "string") return layout;
        return typeof layout?.name === "string" ? layout.name : null;
      } catch {
        return null;
      }
    },
    select(name) {
      const result = callHerdr("do", "layout.switch", "--name", name);
      if (result.status !== 0) throw new Error(`Herdr could not select the layout: ${name}`);
    },
  };
}

function quote(path) {
  return "'" + path.replaceAll("'", "'\\''") + "'";
}

export function claudeNode(env = process.env) {
  const node = executable(pathCandidates(process.platform === "win32" ? "node.exe" : "node", env, nodePath));
  if (!node) return "node";
  const temporary = /^(?:v?\d+\.\d+(?:\.\d+)?(?:[-+].*)?|node@\d+|(?:.*_)?fnm_multishells)$/i;
  if (nodePath.dirname(node).split(nodePath.sep).some((component) => temporary.test(component))) return "node";
  for (const root of [env.FNM_MULTISHELL_PATH, env.XDG_RUNTIME_DIR]) {
    if (!root || !nodePath.isAbsolute(root)) continue;
    const relative = nodePath.relative(root, node);
    if (!nodePath.isAbsolute(relative) && relative.split(nodePath.sep)[0] !== "..") return "node";
  }
  return node;
}

function claudeCommand(script) {
  const node = claudeNode();
  if (process.platform !== "win32") return `${node === "node" ? node : quote(node)} ${quote(script)}`;
  const file = script.replaceAll("\\", "/");
  if (node === "node" && !file.includes("'")) return `node '${file}'`;

  const psFile = file.replaceAll("'", "''");
  const psNode = node.replaceAll("'", "''");
  const command = `[Console]::InputEncoding = [Text.Encoding]::UTF8; $OutputEncoding = [Text.Encoding]::UTF8; [Console]::In.ReadToEnd() | & '${psNode}' '${psFile}'`;
  return "powershell.exe -NoProfile -EncodedCommand " + Buffer.from(command, "utf16le").toString("base64");
}

function previousClaudeRow(row) {
  if (row?.type !== "command") return false;
  const node = claudeNode();
  const interpreters = ["node", quote(node), quote(process.execPath), `"${process.execPath}"`];
  for (const name of ["agent-paddock/" + stateScript, "package/" + stateScript, "tools/claude-status.mjs"]) {
    const path = nodePath.join(repository, name);
    for (const format of new Set([path, path.replaceAll("\\", "/")])) {
      if ([format, quote(format), `"${format}"`].some((arg) =>
        interpreters.some((node) => row.command === `${node} ${arg}`))) return true;
    }
  }
  return false;
}

function scheduleClaude({ uninstall, quota, record, position, schedule, backup, print }) {
  if (!quota && !record.claude) return;
  const settingsPath = record.claude?.path ?? position.claude;
  let file;
  let settingsData;
  try {
    if (settingsPath !== position.claude) throw new Error("The previous user environment is required.");
    file = read(settingsPath);
    settingsData = file ? readObject(file) : {};
  } catch (error) {
    const reason = error instanceof SyntaxError ? "contain invalid JSON" : "could not be read";
    print(`Claude settings ${reason}. File kept: ${settingsPath}`);
    if (uninstall) {
      const command = record.claude.installed.command;
      const previous = record.claude.previous?.command;
      print(`Open the Claude settings yourself and, if statusLine.command still has this value, ${previous ? "restore the previous command" : "remove the command field"}: ${command}`);
      if (previous) print(`Previous Claude command: ${previous}`);
      print("Then run uninstall again. The Claude script and install record are kept for now.");
      return true;
    }
    return;
  }
  const existing = settingsData.statusLine;
  const managed = record.claude && existing?.command === record.claude.installed.command;
  if (uninstall) {
    if (!managed) {
      if (Object.hasOwn(settingsData, "statusLine")) print("Claude statusLine was changed, kept.");
      return;
    }
    if (record.claude.previous) {
      settingsData.statusLine = { ...existing, command: record.claude.previous.command };
    } else {
      const { command, ...remaining } = existing;
      if (remaining.type === record.claude.installed.type) delete remaining.type;
      if (Object.keys(remaining).length) settingsData.statusLine = remaining;
      else delete settingsData.statusLine;
    }
  } else {
    if (!quota && !managed) return;
    if (Object.hasOwn(settingsData, "statusLine") && !managed && !previousClaudeRow(existing)) {
      print("Claude statusLine is already set, kept.");
      return;
    }
    const installed = {
      ...(managed || previousClaudeRow(existing) ? existing : {}),
      type: "command",
      command: claudeCommand(nodePath.join(position.app, stateScript)),
    };
    if (managed && isDeepStrictEqual(existing, installed)) return;
    settingsData.statusLine = installed;
    record.claude = {
      path: position.claude, installed,
      previous: managed ? record.claude.previous : existing,
      fileExisted: managed ? record.claude.fileExisted : Boolean(file),
    };
  }
  if (file) backup("claude/settings.json", file, true);
  const remove = uninstall && !record.claude.fileExisted && Object.keys(settingsData).length === 0;
  schedule(position.claude, file, remove ? null : { data: json(settingsData), mode: file?.mode ?? 0o600 },
    uninstall ? "Will restore Claude statusLine" : "Will set Claude statusLine");
}

function object(value) {
  return value && typeof value === "object" && !Array.isArray(value);
}

function scheduleKey({ uninstall, record, position, packageKeys, schedule, backup, print }) {
  if (!packageKeys && !record.keyList) return;
  const path = nodePath.join(position.app, keyLabel);
  let file;
  let keyList;
  try {
    file = read(path);
    if (file) keyList = readObject(file);
  } catch {
    print(`Could not read the keybindings. Fix the file and run the command again: ${path}`);
    return;
  }
  if (!file) {
    delete record.keyList;
    if (!uninstall) print("Open Herdr once and run setup again. There is no search shortcut for now.");
    return;
  }

  const previous = record.keyList;
  const added = [];
  const newSections = new Set(previous?.newSections);
  for (const input of previous?.added ?? []) {
    const { section, key, value } = input;
    if (!Object.hasOwn(keyList, section) || !object(keyList[section]) ||
        !Object.hasOwn(keyList[section], key) || !isDeepStrictEqual(keyList[section][key], value)) continue;
    if (uninstall) delete keyList[section][key];
    else added.push(input);
  }
  if (uninstall) {
    for (const section of newSections) {
      if (object(keyList[section]) && !Object.keys(keyList[section]).length) delete keyList[section];
    }
    delete record.keyList;
  } else if (packageKeys) {
    for (const [section, bindings] of Object.entries(readObject(packageKeys))) {
      if (!/^(layout|mod):agent-paddock$/.test(section) || !object(bindings)) {
        throw new Error(`Invalid keybinding section in the package: ${section}`);
      }
      if (Object.hasOwn(keyList, section) && !object(keyList[section])) {
        print(`Existing keybinding section kept: ${section}`);
        continue;
      }
      for (const [key, value] of Object.entries(bindings)) {
        if (added.some((input) => input.section === section && input.key === key)) continue;
        const full = ["layout:agent-paddock", "mod:agent-paddock", "global", "terminal"].some((space) =>
          object(keyList[space]) && Object.keys(keyList[space]).some((name) => name.toLowerCase() === key.toLowerCase()));
        if (full) {
          print(`Existing keybinding kept: ${section} / ${key}`);
          continue;
        }
        if (!Object.hasOwn(keyList, section)) {
          keyList[section] = {};
          newSections.add(section);
        }
        Object.defineProperty(keyList[section], key, { value: value, enumerable: true, writable: true, configurable: true });
        added.push({ section, key, value });
      }
    }
    if (added.length) record.keyList = {
      added, newSections: [...newSections], fileExisted: previous?.fileExisted ?? true,
    };
    else delete record.keyList;
  }

  if (isDeepStrictEqual(keyList, readObject(file))) return;
  backup(keyLabel, file);
  const remove = uninstall && previous?.fileExisted === false && !Object.keys(keyList).length;
  schedule(path, file, remove ? null : { data: json(keyList), mode: file.mode }, "Will update Herdr keybindings");
}

function same(one, two) {
  return one === two || (one && two && one.data.equals(two.data) &&
    (process.platform === "win32" || one.mode === two.mode));
}

function removeFolder(path) {
  try {
    fs.rmdirSync(path);
  } catch (error) {
    if (!["ENOENT", "ENOTEMPTY", "EEXIST"].includes(error.code)) throw error;
  }
}

function selectLayout(herdr, name) {
  // Herdr reloads file changes asynchronously.
  for (let trial = 0; ; trial++) {
    try {
      herdr.select(name);
      if (herdr.readLayout() === name) return;
      throw new Error(`Herdr did not confirm the layout change: ${name}`);
    } catch (error) {
      if (trial === 5) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
    }
  }
}

function undoLast(operation, herdr, print, app) {
  const { transition, steps, folders } = operation;
  let missing = false;
  const attempt = (operation) => {
    try {
      operation();
    } catch (error) {
      print(`Kept during rollback: ${error.message}`);
      missing = true;
    }
  };
  const restoreLayout = () => {
    if (transition && herdr.readLayout() === transition.after) selectLayout(herdr, transition.before);
  };
  const undoTarget = ({ path, before, after }) => {
    const existing = read(path);
    if (same(existing, before)) return false;
    if (!same(existing, after)) throw new Error(`The file changed later: ${path}`);
    return true;
  };
  const restoreFolder = (folder) => {
    validateParents(folder);
    if (info(folder)?.isDirectory()) removeFolder(folder);
  };
  const relativePath = (path) => nodePath.relative(app, path).split(nodePath.sep).join("/");
  const backups = [];
  if (transition?.after === "agent-paddock") attempt(restoreLayout);
  for (const step of [...steps].reverse()) {
    if (backupPattern.test(relativePath(step.path))) backups.push(step);
    else attempt(() => {
      if (undoTarget(step)) write(step.path, step.before, { app });
    });
  }
  if (transition?.before === "agent-paddock") attempt(restoreLayout);
  const backupFolders = [];
  for (const folder of folders) {
    if (relativePath(folder).split("/")[0] === ".agent-paddock-backups") backupFolders.push(folder);
    else attempt(() => restoreFolder(folder));
  }

  // If any file is kept, leave all transaction backups available for manual recovery.
  const toRemove = [];
  for (const step of backups) attempt(() => {
    if (undoTarget(step)) toRemove.push(step);
  });
  const removed = [];
  if (!missing) {
    for (const step of toRemove) {
      attempt(() => {
        if (!undoTarget(step)) return;
        write(step.path, step.before, { app });
        removed.push(step);
      });
      if (missing) break;
    }
    if (!missing) {
      for (const folder of backupFolders) attempt(() => restoreFolder(folder));
    }
  }
  if (missing) {
    for (const { path, after } of removed) attempt(() => {
      if (!read(path)) write(path, after, { app });
    });
    for (const { path } of backups) {
      if (fs.existsSync(path)) print(`Operation backup kept: ${path}`);
    }
  }
  return missing;
}

function timestampOf() {
  return new Date().toISOString().replace(/[-:.]/g, "") + "-" + randomUUID();
}

function archiveOperation(daily, print) {
  const archive = daily.replace(/\.json$/, `-${timestampOf()}.json`);
  fs.renameSync(daily, archive);
  print(`Operation record set aside: ${archive}`);
}

function readOperation(file, position) {
  const operation = readObject(file);
  const permitted = (path) => {
    const name = nodePath.relative(position.app, path).split(nodePath.sep).join("/");
    return path === position.claude || name === recordLabel || name === keyLabel || packagePath(name) ||
      (backupPattern.test(name) && (
        packagePath(name.replace(backupPattern, "")) || [keyLabel, "claude/settings.json"].includes(name.replace(backupPattern, ""))
      ));
  };
  const tops = new Set();
  for (const step of operation.steps) {
    if (!nodePath.isAbsolute(step.path) || !permitted(step.path)) throw new Error("Invalid file path in the rollback record.");
    for (let top = nodePath.dirname(step.path); nodePath.dirname(top) !== top; top = nodePath.dirname(top)) tops.add(top);
    for (const state of [step.before, step.after]) {
      if (state) state.data = Buffer.from(state.data.data);
    }
  }
  if (operation.folders.some((path) => !tops.has(path))) throw new Error("Invalid folder in the rollback record.");
  return operation;
}

function lockAll(path) {
  const create = () => fs.writeFileSync(path, String(process.pid), { flag: "wx", mode: 0o600 });
  try {
    create();
    return;
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
  const lock = info(path);
  if (!lock) return create();
  const content = read(path)?.data.toString().trim() ?? "";
  const owner = /^\d+$/.test(content) ? Number(content) : NaN;
  let invalid = Date.now() - lock.mtimeMs > 10 * 60_000;
  if (Number.isInteger(owner) && owner > 0 && owner <= 0x7fffffff) {
    try {
      process.kill(owner, 0);
      invalid = false;
    } catch (error) {
      invalid = error.code === "ESRCH";
    }
  }
  const last = info(path);
  if (invalid && last && last.ino === lock.ino && last.mtimeMs === lock.mtimeMs &&
      read(path)?.data.toString().trim() === content) {
    fs.unlinkSync(path);
    return create();
  }
  throw new Error(`Setup is locked. If no other install or uninstall is running, delete this file and try again: ${path}`);
}

function manualLayout(herdr, name, print) {
  const shortcut = process.platform === "darwin" ? "Cmd+Shift+L" : "Ctrl+Shift+L";
  print(`Open Herdr and press ${shortcut} to switch to the ${name === "agent-paddock" ? "Agent Paddock" : name} layout.`);
  if (!herdr.program) return;
  const ps = (value) => "'" + value.replaceAll("'", "''") + "'";
  const arg = process.platform === "win32" ? ps : quote;
  const press = process.platform === "win32" ? "& " : "";
  print(`To select the layout from a terminal: ${press}${arg(herdr.program)} do layout.switch --name ${name === "agent-paddock" ? name : arg(name)}`);
}

function removeEmptyModFolders(folder) {
  validateParents(folder);
  if (!info(folder)?.isDirectory()) return;
  for (const input of fs.readdirSync(folder, { withFileTypes: true })) {
    if (input.isDirectory()) removeEmptyModFolders(nodePath.join(folder, input.name));
  }
  removeFolder(folder);
}

function prepare({ uninstall, quota, position, herdr, print, source }) {
  const recordPath = nodePath.join(position.app, recordLabel);
  const previousRecord = read(recordPath);
  if (uninstall && !previousRecord) {
    print("No Agent Paddock installation to remove.");
    return null;
  }
  const record = readRecord(previousRecord);
  const steps = [];
  const folders = new Set();
  const operationIdentity = timestampOf();
  function schedule(path, before, after, description) {
    if (same(before, after)) return;
    if (after) {
      for (let top = nodePath.dirname(path); !info(top); top = nodePath.dirname(top)) folders.add(top);
    }
    if (description) print(`${description}: ${path}`);
    steps.push({ path, before, after });
  }
  function saveBackup(name, file, custom = false) {
    const backup = `.agent-paddock-backups/${operationIdentity}/${name}`;
    schedule(nodePath.join(position.app, backup), null, custom ? { ...file, mode: 0o600 } : file, "Will back up");
    return backup;
  }

  const files = uninstall ? new Map() : new Map([
    [layoutData, { ...read(nodePath.join(source, layoutData)), mode: 0o644 }],
    ...packageFiles(nodePath.resolve(source, modRoot), modRoot),
  ]);
  if (!uninstall && !files.get(layoutData).data) throw new Error("The Agent Paddock layout is missing from the package.");
  // The mod reads the package digest to detect a freshly installed layout.
  if (!uninstall) files.set(modRoot + "package-digest.txt", { data: Buffer.from(digest(files.get(layoutData).data) + "\n"), mode: 0o644 });

  const packageLayout = () => files.get(layoutData) ?? read(nodePath.join(source, layoutData));
  for (const [name, next] of files) {
    if (!packagePath(name)) throw new Error(`Invalid package file name: ${name}`);
    const path = nodePath.join(position.app, name);
    const before = read(path);
    const previous = record.files[name];
    let backup = previous?.backup ?? null;
    if (before && !managedFile(name, before, previous, packageLayout)) backup = saveBackup(name, before);
    // Back up the themed layout too, while retaining the original pre-install backup.
    else if (before && digest(before.data) !== previous.digest) saveBackup(name, before);
    schedule(path, before, next, before ? "Will update" : "Will copy");
    record.files[name] = {
      digest: digest(next.data), backup,
      ...(name === layoutData && { packageLayout: next.data.toString("utf8") }),
    };
  }
  const keepClaude = scheduleClaude({ uninstall, quota, record, position, schedule, backup: saveBackup, print });
  if (uninstall && !keepClaude) record.claude = null;
  scheduleKey({ uninstall, record, position, packageKeys: files.get(modRoot + keyLabel), schedule, backup: saveBackup, print });
  for (const [name, previous] of Object.entries(record.files)) {
    if (files.has(name) || (name === stateScript && keepClaude)) continue;
    const path = nodePath.join(position.app, name);
    const before = read(path);
    const backup = previous.backup && nodePath.join(position.app, previous.backup);
    const managed = before && managedFile(name, before, previous, packageLayout);
    if (managed && digest(before.data) !== previous.digest) saveBackup(name, before);
    if (!managed) {
      if (before) print(`Changed file kept: ${path}`);
      if (backup) print(`Backup of the previous file: ${backup}`);
    } else if (backup) {
      const undo = read(backup);
      if (!undo) throw new Error(`Backup to restore not found: ${backup}`);
      schedule(path, before, undo, "Will restore from backup");
    } else {
      schedule(path, before, null, "Will remove");
    }
    delete record.files[name];
  }

  const active = herdr.readLayout();
  let transition = null;
  if (uninstall) {
    if (active === "agent-paddock" && record.previousLayout !== "agent-paddock") {
      transition = { before: active, after: record.previousLayout || "main" };
    } else if (!active) {
      manualLayout(herdr, record.previousLayout || "main", print);
    }
  } else if (active && active !== "agent-paddock") {
    record.previousLayout = active;
    transition = { before: active, after: "agent-paddock" };
  } else if (active === "agent-paddock" && !previousRecord && record.files[layoutData].backup) {
    record.previousLayout = active;
  } else if (!active) {
    manualLayout(herdr, "agent-paddock", print);
  }
  if (transition) print(`Will select the ${transition.after} layout in Herdr.`);
  const keepRecord = uninstall && Boolean(keepClaude || record.keyList);
  schedule(recordPath, previousRecord, uninstall && !keepRecord ? null : { data: json(record), mode: 0o600 });
  return { transition, steps, keepRecord, folders: [...folders].sort((a, b) => b.length - a.length) };
}

/** A partially completed operation returns false. */
export function runInstaller({ uninstall, quota, trial }, {
  position = paths(),
  packageRoot = nodePath.join(repository, "agent-paddock"),
  herdr,
  print = console.log,
} = {}) {
  herdr = herdr === undefined
    ? herdrCommands(executable(herdrCandidates(process.env, process.platform)), position.app)
    : herdr ?? herdrCommands(null, position.app);
  if (!uninstall && herdr.program === null) {
    throw new Error("Herdr not found. Install the Herdr desktop app and try again.");
  }
  const source = nodePath.resolve(packageRoot);
  const app = nodePath.resolve(position.app);
  const relative = nodePath.relative(source.toLowerCase(), app.toLowerCase());
  if (!relative || (!relative.startsWith(".." + nodePath.sep) && relative !== ".." && !nodePath.isAbsolute(relative))) {
    throw new Error("The Herdr location must be outside the package folder.");
  }
  const option = { uninstall, quota, position, herdr, source, print: trial ? (text) => print("Dry run · " + text) : print };
  const daily = nodePath.join(app, ".agent-paddock-operation.json");
  const lock = nodePath.join(app, ".agent-paddock-install.lock");
  if (trial) {
    if (read(daily)) option.print("The unfinished operation will be rolled back on a real run. Then try again.");
    else prepare(option);
    return;
  }
  validateParents(app);
  const appExisted = info(app);
  if (uninstall && !appExisted) {
    print("No Agent Paddock installation to remove.");
    return;
  }
  fs.mkdirSync(app, { recursive: true, mode: 0o700 });
  lockAll(lock);
  try {
    const partial = read(daily);
    if (partial) {
      const missing = undoLast(readOperation(partial, position), herdr, print, app);
      archiveOperation(daily, print);
      if (missing) {
        print("The other steps were rolled back. Run the command again to continue.");
        return false;
      }
      print("The unfinished operation was rolled back.");
    }
    const operation = prepare(option);
    if (!operation || (!uninstall && !operation.steps.length && !operation.transition)) return;
    write(daily, { data: json(operation), mode: 0o600 });
    try {
      const { transition, steps } = operation;
      if (transition && uninstall) selectLayout(herdr, transition.after);
      for (const { path, before, after } of steps) {
        if (!same(read(path), before)) throw new Error(`The file changed during the operation: ${path}`);
        write(path, after, { app });
      }
      if (transition && !uninstall) selectLayout(herdr, transition.after);
      fs.unlinkSync(daily);
    } catch (error) {
      let missing;
      try {
        missing = undoLast(operation, herdr, print, app);
        if (missing) archiveOperation(daily, print);
        else fs.unlinkSync(daily);
      } catch (undoError) {
        throw new Error(`${error.message}\nRollback could not finish: ${undoError.message}\nOperation record: ${daily}`);
      }
      throw new Error(`${error.message}\n${missing ? "Unchanged steps were rolled back." : "The operation was rolled back."}`);
    }
    if (uninstall) {
      removeEmptyModFolders(nodePath.resolve(app, modRoot));
      print(operation.keepRecord ? "Uninstall partly finished. Fix the kept settings and run it again." : "Agent Paddock removed.");
      return !operation.keepRecord;
    } else {
      print("Agent Paddock is ready.");
    }
  } finally {
    fs.unlinkSync(lock);
    if (!appExisted) removeFolder(app);
  }
}

function main(args) {
  const [operation, ...flags] = args[0]?.startsWith("-") ? ["install", ...args] : args;
  if (!["install", "uninstall"].includes(operation) ||
      flags.some((name) => !["--dry-run", ...(operation === "install" ? ["--claude-usage"] : [])].includes(name))) {
    throw new Error("Usage: install [--dry-run] [--claude-usage] or uninstall [--dry-run]");
  }
  const completed = runInstaller({ uninstall: operation === "uninstall", quota: flags.includes("--claude-usage"), trial: flags.includes("--dry-run") });
  if (completed === false) process.exitCode = 1;
}

if (process.argv[1] && nodePath.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (Number(process.versions.node.split(".")[0]) < 20) throw new Error("Node.js 20 or later is required.");
    main(process.argv.slice(2));
  } catch (error) {
    console.error(`Agent Paddock: ${error.message}`);
    process.exitCode = 1;
  }
}
