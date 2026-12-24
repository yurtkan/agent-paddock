import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, utimesSync, writeFileSync } from "node:fs";
import { parseSettings, validateSettings } from "../core/settings.js";
import { sessionValid } from "../core/resume.js";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import {
  unlink, link, emptyBoard, parse, handoff, edit, add, markCriterion, remove, ask, move, reply, answerQuestion, write,
} from "../core/board.js";

const lockPrefix = "board.json.lock-";
const lockDuration = 30_000;
const folderLabel = ".herdr";
const fileLabel = "board.json";
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const waitingArea = new Int32Array(new SharedArrayBuffer(4));

const help = `Usage: node board.mjs [--project folder] <command>
  list [--json]
  add "title" [--writer claude:sonnet] [--reviewer codex:gpt-6.2-sol] [--dependencies 1,2] [--json]
  move 3 review
  link 3 writer [address]
  session 3 writer <session-id>
  write-settings '{"settingsData":{},"previous":null}'
  ask 3 "question" [--option "Yes"] [--option "No"] [--description "why you ask"] [--approval]
  reply 3
  remove 3
  operation '{"name":"move","args":[3,"review"]}'
  undo <digest>
  help`;

function fileOperation(operation) {
  for (let attempt = 0; ; attempt++) {
    try {
      return operation();
    } catch (error) {
      if (attempt === 4 || !["EPERM", "EBUSY", "EACCES"].includes(error.code)) throw error;
      Atomics.wait(waitingArea, 0, 0, 15 * (attempt + 1));
    }
  }
}

function existing(operation) {
  try {
    return fileOperation(operation);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return null;
  }
}

function read(path) {
  return existing(() => readFileSync(path));
}

function boardText(path) {
  const data = read(path);
  if (data === null) return null;
  try {
    return decoder.decode(data);
  } catch (error) {
    if (error.code !== "ERR_ENCODING_INVALID_ENCODED_DATA") throw error;
    throw new Error("The board file contains invalid UTF-8");
  }
}

function uninstall(path) {
  existing(() => unlinkSync(path));
}

function clear(paths, saved) {
  let firstError;
  for (const path of paths) {
    try {
      uninstall(path);
    } catch (error) {
      firstError ??= error;
    }
  }
  if (firstError && !saved) throw firstError;
}

function releaseLock(data) {
  try {
    const lock = JSON.parse(decoder.decode(data));
    if (Number.isSafeInteger(lock?.time) && lock.time > 0 &&
      (lock.ticket === null || (Number.isSafeInteger(lock.ticket) && lock.ticket > 0))) {
      return lock;
    }
  } catch {
    // Use modification time to detect stale locks when the record is absent or invalid.
  }
  return null;
}

function readLocks(folder) {
  const locks = [];
  for (const name of fileOperation(() => readdirSync(folder))) {
    if (!name.startsWith(lockPrefix)) continue;
    const path = join(folder, name);
    const data = read(path);
    if (data === null) continue;

    const lock = releaseLock(data);
    const time = lock?.time ?? existing(() => statSync(path))?.mtimeMs;
    if (time === undefined) continue;
    if (Date.now() - time >= lockDuration) {
      if (read(path)?.equals(data)) uninstall(path);
    } else {
      locks.push({ ticket: lock?.ticket ?? null, name });
    }
  }
  return locks;
}

async function lockAll(folder, name, temporary, operation) {
  const path = join(folder, name);
  const time = Date.now();
  const publish = (ticket) => {
    writeFileSync(temporary, JSON.stringify({ ticket, time }), { flag: "wx" });
    fileOperation(() => renameSync(temporary, path));
  };

  let savedItem = false;
  try {
    // Each process writes its own ticket. Wait for ticket selection to finish so identical tickets can be sorted by filename.
    publish(null);
    const ticket = readLocks(folder).reduce((largest, lock) =>
      Math.max(largest, lock.ticket ?? 0), 0) + 1;
    if (Date.now() - time >= lockDuration) return false;
    publish(ticket);

    while (Date.now() - time < lockDuration) {
      const locks = readLocks(folder);
      if (!locks.some((lock) => lock.name === name)) return false;
      const previous = locks.some((lock) => lock.name !== name &&
        (lock.ticket === null || lock.ticket < ticket ||
          (lock.ticket === ticket && lock.name < name)));
      if (!previous) {
        savedItem = operation(() => Date.now() - time < lockDuration && read(path) !== null);
        return savedItem;
      }
      await wait(15);
    }
    return false;
  } finally {
    clear([path, temporary], savedItem);
  }
}

// Run the callback after writing the board while still holding the lock.
function changeBoard(folder, path, operation, after) {
  return writeAtomic(folder, path, boardText, write, (text) => text === null ? emptyBoard() : parse(text), operation, after);
}

async function writeAtomic(folder, path, readText, encode, parseCode, operation, after) {
  mkdirSync(folder, { recursive: true });
  for (;;) {
    const identity = randomUUID();
    const temporaryLock = join(folder, `.board-lock-${identity}.tmp`);
    const temporaryBoard = join(folder, `.board-${identity}.tmp`);
    const savedItem = await lockAll(folder, lockPrefix + identity, temporaryLock, (isLockValid) => {
      let wasWritten = false;
      try {
        while (isLockValid()) {
          const text = readText(path);
          const board = parseCode(text);
          let result;
          try {
            result = operation(board, Date.now(), text);
          } catch (error) {
            if (readText(path) !== text) continue;
            throw error;
          }
          writeFileSync(temporaryBoard, encode(result));
          wasWritten = fileOperation(() => {
            if (!isLockValid() || readText(path) !== text) return false;
            renameSync(temporaryBoard, path);
            return true;
          });
          if (wasWritten) {
            after?.(result);
            return result;
          }
        }
        return false;
      } finally {
        clear([temporaryBoard], wasWritten);
      }
    });
    if (savedItem) return savedItem;
  }
}

// Allow only the operations listed here.
const OPERATIONS = { add, move, edit, remove, link, unlink, handoff, markCriterion, answerQuestion };
const UNDO_LIMIT = 20;

const summarize = (text) => createHash("sha256").update(text).digest("hex");
const undoFolder = () => join(homedir(), ".agent-paddock", "undo");
const undoPath = (identity) => join(undoFolder(), `${identity}.json`);
const contentDigest = (text) => summarize(JSON.stringify(parse(text)));

function writeUndo(file, record) {
  const temporary = `${file}.tmp`;
  writeFileSync(temporary, JSON.stringify(record));
  fileOperation(() => renameSync(temporary, file));
}

/** Read undo records newest first, skipping unreadable files. */
function undoRecords(path) {
  const folder = undoFolder();
  return readdirSync(folder).filter((name) => name.endsWith(".json")).flatMap((name) => {
    const file = join(folder, name);
    try {
      const record = JSON.parse(readFileSync(file, "utf8"));
      return record.path === path ? [{ file, record, time: statSync(file).mtimeMs }] : [];
    } catch {
      return [];
    }
  }).sort((a, b) => b.time - a.time);
}

/** A failure to save undo history does not invalidate a committed board change. */
function storeUndo(record) {
  const identity = randomUUID();
  try {
    mkdirSync(undoFolder(), { recursive: true });
    writeUndo(undoPath(identity), record);
  } catch {
    return undefined;
  }
  try {
    for (const { file } of undoRecords(record.path).slice(UNDO_LIMIT)) uninstall(file);
  } catch {
    // Retry pruning on the next write.
  }
  return identity;
}

async function applyOperation(folder, path, json) {
  let request;
  try {
    request = JSON.parse(json);
  } catch {
    throw new Error("The operation must be JSON");
  }
  if (!Object.hasOwn(OPERATIONS, request?.name) || !Array.isArray(request.args)) throw new Error("This operation is not allowed");
  const apply = (board, now) => {
    // Check the observed assignment and stage while holding the lock.
    if (request.name === "handoff" && request.seen) {
      const task = board.tasks.find((g) => g.number === request.args[0]);
      if (["writerAgent", "reviewerAgent", "stage"].some((space) => task?.[space] !== request.seen[space])) {
        throw new Error("The card changed, try again");
      }
    }
    // remove does not need a timestamp.
    return request.name === "remove" ? remove(board, ...request.args) : OPERATIONS[request.name](board, ...request.args, now);
  };
  // Validate the request before creating .herdr.
  if (boardText(path) === null) apply(emptyBoard(), Date.now());

  let digest;
  let previous;
  let identity;
  const result = await changeBoard(folder, path, (board, now, text) => {
    const next = apply(board, now);
    const newText = write(next);
    digest = contentDigest(newText);
    // Sending an answer has an external effect, so it cannot be undone.
    previous = newText === text || request.name === "answerQuestion" ? undefined : text ?? write(emptyBoard());
    return next;
  }, () => {
    if (previous !== undefined) identity = storeUndo({ path, digest, previous });
  });
  return { digest, identity, ...(request.name === "add" ? { number: result.lastNumber } : {}) };
}

/** Restore the prior board only if the recorded digest matches. Keep the task counter monotonic. */
async function undoLast(folder, path, identity) {
  if (!/^[0-9a-f-]{36}$/.test(identity)) throw new Error("Invalid undo ID");
  const readRecord = () => {
    const stored = boardText(undoPath(identity));
    if (stored === null) throw new Error("This step can no longer be undone");
    const record = JSON.parse(stored);
    if (record.path !== path) throw new Error("The undo record belongs to another board");
    return record;
  };
  // Validate the request before creating .herdr.
  readRecord();
  let record;
  let digest;
  await changeBoard(folder, path, (board, now, text) => {
    // Re-read under the lock because pruning or an earlier undo can change the record.
    record = readRecord();
    if (text === null || contentDigest(text) !== record.digest) throw new Error("The board changed in the meantime");
    const previous = parse(record.previous);
    const result = { ...previous, lastNumber: Math.max(previous.lastNumber, board.lastNumber) };
    digest = contentDigest(write(result));
    return result;
  }, () => {
    // Once the board is restored, cleanup cannot change the result.
    try {
      // Update the preceding step's digest after advancing the task counter. Preserve prune order.
      const previousDigest = contentDigest(record.previous);
      for (const k of undoRecords(path)) {
        if (k.file === undoPath(identity) || k.record.digest !== previousDigest) continue;
        writeUndo(k.file, { ...k.record, digest });
        utimesSync(k.file, new Date(k.time), new Date(k.time));
      }
    } catch {
      // An out-of-date digest makes this step unavailable.
    }
    try {
      uninstall(undoPath(identity));
    } catch {
      // Drop records inconsistent with the board.
    }
  });
  return { digest };
}

function split(args) {
  const positions = [];
  const selections = new Map();
  for (let i = 0; i < args.length; i++) {
    const argument = args[i];
    if (!argument.startsWith("--")) {
      positions.push(argument);
      continue;
    }
    if (argument === "--json" || argument === "--approval") {
      if (selections.has(argument)) throw new Error(`${argument} can be used only once`);
      selections.set(argument, true);
      continue;
    }
    if (!["--project", "--writer", "--reviewer", "--dependencies", "--option", "--description"].includes(argument)) {
      throw new Error(`Unknown option: ${argument}`);
    }
    const value = args[++i];
    if (value === undefined || value.startsWith("--")) throw new Error(`${argument} needs a value`);
    if (argument === "--option") {
      selections.set(argument, [...(selections.get(argument) ?? []), value]);
    } else {
      if (selections.has(argument)) throw new Error(`${argument} can be used only once`);
      selections.set(argument, value);
    }
  }
  return { positions, selections };
}

function parseTaskNumber(text) {
  if (!/^[1-9][0-9]*$/.test(text) || !Number.isSafeInteger(Number(text))) {
    throw new Error("Invalid task number");
  }
  return Number(text);
}

function toolSelection(value) {
  if (value === undefined) return null;
  const matching = /^(claude|codex|agy):(.+)$/.exec(value);
  if (!matching) throw new Error("Write the agent choice as tool:model");
  return { tool: matching[1], model: matching[2] };
}

function projectRoot(project) {
  if (project !== undefined) {
    if (!project.trim()) throw new Error("The project folder cannot be empty");
    return resolve(project);
  }
  const git = spawnSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8", windowsHide: true });
  return git.status === 0 && git.stdout.trim() ? git.stdout.trim() : process.cwd();
}

async function writeSettings(folder, requestText) {
  const { settingsData, previous } = JSON.parse(requestText);
  const clean = validateSettings(settingsData);
  if (previous !== null && typeof previous !== "string") throw new Error("The previous settings text is required");
  const path = join(folder, "settings.json");
  const checkLink = (target) => {
    if (existing(() => lstatSync(target))?.isSymbolicLink()) throw new Error("Project settings cannot use symbolic links");
  };
  checkLink(folder);
  const readText = (target) => {
    checkLink(folder);
    checkLink(target);
    const data = read(target);
    return data === null ? null : decoder.decode(data);
  };
  await writeAtomic(folder, path, readText, write, parseSettings, (_settings, _now, text) => {
    if (text !== previous) throw new Error("The settings changed. Reopen the window.");
    return clean;
  });
}

function saveSession(board, number, role, identity, now) {
  if (!["writer", "reviewer"].includes(role) || !sessionValid(identity)) throw new Error("Invalid agent role or session ID");
  const task = board.tasks.find((g) => g.number === number);
  const address = process.env.HC_TERMINAL_ID;
  if (!address || task?.[`${role}Agent`] !== address || !task[role]) throw new Error("Only the agent linked to the task can save its session");
  return { ...board, tasks: board.tasks.map((g) => g === task
    ? { ...g, changedAt: now, [`${role}Session`]: { address, tool: g[role].tool, identity } } : g) };
}

async function runScript(args) {
  const { positions: [command = "help", ...values], selections } = split(args);
  const formats = new Map([
    ["help", [0, 0]],
    ["operation", [1, 1]],
    ["undo", [1, 1]],
    ["write-settings", [1, 1]],
    ["session", [3, 3]],
    ["list", [0, 0, "--json"]],
    ["add", [1, 1, "--writer", "--reviewer", "--dependencies", "--json"]],
    ["move", [2, 2]],
    ["link", [2, 3]],
    ["ask", [2, 2, "--option", "--description", "--approval"]],
    ["reply", [1, 1]],
    ["remove", [1, 1]],
  ]);
  if (!formats.has(command)) throw new Error(`Unknown command: ${command}`);
  const [min, max, ...permissions] = formats.get(command);
  if (values.length < min || values.length > max) {
    throw new Error(`Wrong number of arguments for ${command}. Run the help command for usage`);
  }
  for (const selection of selections.keys()) {
    if (selection !== "--project" && !permissions.includes(selection)) throw new Error(`Invalid option for ${command}: ${selection}`);
  }
  if (command === "help") {
    console.log(help);
    return;
  }

  const folder = join(projectRoot(selections.get("--project")), folderLabel);
  const path = join(folder, fileLabel);
  if (["operation", "undo", "write-settings"].includes(command)) {
    const project = projectRoot(selections.get("--project"));
    // Avoid recreating a deleted project folder.
    if (!statSync(project, { throwIfNoEntry: false })?.isDirectory()) throw new Error("Project folder not found");
    if (command === "write-settings") return writeSettings(folder, values[0]);
    const result = command === "operation"
      ? await applyOperation(folder, path, values[0])
      : await undoLast(folder, path, values[0]);
    console.log(JSON.stringify(result));
    return;
  }
  if (command === "list") {
    const text = boardText(path);
    const board = text === null ? emptyBoard() : parse(text);
    if (selections.has("--json")) {
      process.stdout.write(write(board));
    } else if (board.tasks.length === 0) {
      console.log("No tasks on the board");
    } else {
      const stages = { plan: "Plan", "in-progress": "In progress", review: "Review",
        waiting: "Waiting for you", done: "Done" };
      for (const task of board.tasks) {
        console.log(`T-${task.number} [${stages[task.stage]}] ${task.name.replace(/\s+/g, " ")}`);
      }
    }
    return;
  }

  const [first, secondary, third] = values;
  if (command === "add") {
    const dependsOn = selections.get("--dependencies");
    const fields = {
      name: first,
      writer: toolSelection(selections.get("--writer")),
      reviewer: toolSelection(selections.get("--reviewer")),
      dependsOn: dependsOn === undefined ? [] : dependsOn.split(",").map(parseTaskNumber),
    };
    const board = await changeBoard(folder, path, (board, now) => add(board, fields, now));
    const task = board.tasks.at(-1);
    process.stdout.write(selections.has("--json") ? write(task) : `T-${task.number}\n`);
    return;
  }

  const number = parseTaskNumber(first);
  const operations = {
    move: (board, now) => move(board, number, secondary, now),
    link: (board, now) => link(board, number, secondary, third ?? process.env.HC_TERMINAL_ID, now),
    session: (board, now) => saveSession(board, number, secondary, third, now),
    ask: (board, now) => ask(board, number, secondary, selections.get("--option") ?? [], now, process.env.HC_TERMINAL_ID || null,
      selections.get("--description"), selections.has("--approval")),
    reply: (board, now) => reply(board, number, now),
    remove: (board) => remove(board, number),
  };
  await changeBoard(folder, path, operations[command]);
}

try {
  await runScript(process.argv.slice(2));
} catch (error) {
  const message = error.code ? `Board operation failed (${error.code})` : error.message;
  console.error(message.replace(/[\r\n\u2028\u2029]+/g, " "));
  process.exitCode = 1;
}
