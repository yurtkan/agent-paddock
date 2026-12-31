import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  link, emptyBoard, parse, edit, add, pastEntries, undoLast, push, remove, ask, move, reply, write,
} from "../agent-paddock/mods/agent-paddock/core/board.js";

const boardCommand = fileURLToPath(new URL("../agent-paddock/mods/agent-paddock/tools/board.mjs", import.meta.url));
const runScript = promisify(execFile);

async function prepareProject(t) {
  const project = await mkdtemp(join(tmpdir(), "agent-paddock-board-"));
  t.after(() => rm(project, { force: true, recursive: true }));
  const folder = join(project, ".herdr");
  await mkdir(folder);
  return { project, folder, path: join(folder, "board.json") };
}

function command(project, ...args) {
  return runScript(process.execPath, [boardCommand, "--project", project, ...args], { timeout: 15_000 });
}

test("Validate the JSON schema and preserve unknown fields", () => {
  const empty = emptyBoard();
  const board = add({ ...empty, extraInfo: true }, {
    name: "First task",
    writer: { tool: "claude", model: "sonnet", extraInfo: 7 },
    criteria: [{ name: "Tests pass", completed: false, extraInfo: 8 }],
  }, 1);
  board.tasks[0].extraInfo = { value: 9 };
  assert.deepEqual(empty, { version: 1, lastNumber: 0, tasks: [] });
  assert.match(write(board), /^\{\n  "version": 1,[\s\S]+\n\}\n$/);
  assert.deepEqual(parse(write(board)), board);
  assert.deepEqual(parse(write(edit(board, 1, { name: "New name" }, 2))).tasks[0], {
    ...board.tasks[0], name: "New name", changedAt: 2,
  });
  assert.throws(() => parse("{"), /invalid JSON/);
  assert.throws(() => parse(write({ ...board, version: 2 })), /Unsupported board version/);
  assert.throws(() => parse(write({ ...board, tasks: [{ ...board.tasks[0], stage: "unknown" }] })), /Invalid task stage/);
  assert.throws(() => parse(write({ ...board, tasks: [board.tasks[0], board.tasks[0]] })), /duplicate task number/);
  assert.throws(() => add(board, { name: "  " }, 2), /cannot be empty/);
  assert.throws(() => add(board, { name: "a".repeat(121) }, 2), /120 characters/);
});

test("Keep completion timestamps through edit and undo and refresh them after a new completion", () => {
  const plan = add(emptyBoard(), { name: "Task" }, 1);
  const done = move(plan, 1, "done", 2);
  const wasEdited = edit(done, 1, { name: "New task title" }, 3);
  assert.equal(parse(write(wasEdited)).tasks[0].completedAt, 2);
  assert.equal(wasEdited.tasks[0].changedAt, 3);

  const opened = move(wasEdited, 1, "plan", 4);
  assert.equal(opened.tasks[0].completedAt, undefined);
  assert.equal(undoLast(push(pastEntries(), wasEdited)).board.tasks[0].completedAt, 2);
  const completedAgain = move(opened, 1, "done", 5);
  assert.equal(completedAgain.tasks[0].completedAt, 5);
  assert.equal(move(completedAgain, 1, "done", 6).tasks[0].completedAt, 5);
});

test("Read older completed records from their change time and preserve that time on edit", () => {
  const board = move(add(emptyBoard(), { name: "Old record" }, 1), 1, "done", 2);
  delete board.tasks[0].completedAt;
  const previous = parse(write(board));
  assert.equal(previous.tasks[0].completedAt, undefined);
  assert.equal(edit(previous, 1, { name: "Edited" }, 3).tasks[0].completedAt, 2);
  assert.throws(() => parse(write({ ...board, tasks: [{ ...board.tasks[0], completedAt: -1 }] })), /Invalid task time/);
});

test("Dependencies constrain progression, edits and deletion", () => {
  let board = add(emptyBoard(), { name: "Prerequisite" }, 1);
  board = add(board, { name: "Follow-up", dependsOn: [1] }, 2);
  board = add(board, { name: "Third task", dependsOn: [2] }, 3);
  assert.throws(() => move(board, 2, "review", 4), { message: "T-1 must finish first" });
  assert.throws(() => ask(board, 2, "Is it ready?", [], 4), { message: "T-1 must finish first" });
  assert.throws(() => edit(board, 1, { dependsOn: [3] }, 4), /form a cycle/);
  assert.throws(() => edit(board, 1, { dependsOn: [1] }, 4), /depend on itself/);
  assert.throws(() => add(board, { name: "Missing dependency", dependsOn: [9] }, 4), /T-9 not found/);
  assert.throws(() => remove(board, 1), /T-2 depends on T-1/);

  const advancing = move(move(board, 1, "done", 4), 2, "review", 5);
  assert.equal(advancing.tasks[1].stage, "review");
  assert.equal(board.tasks[1].stage, "plan");
  assert.equal(board.tasks[1].changedAt, 2);
  assert.equal(add(remove(advancing, 3), { name: "Next" }, 6).tasks.at(-1).number, 4);
});

test("Agent links, questions and replies preserve task stage", () => {
  const board = move(add(emptyBoard(), { name: "Approval" }, 1), 1, "review", 2);
  const linked = link(board, 1, "reviewer", "t12", 3);
  const pending = ask(linked, 1, "Do you approve?", ["Yes", "No"], 4);
  assert.equal(pending.tasks[0].stage, "waiting");
  assert.equal(pending.tasks[0].previousStage, "review");
  assert.deepEqual(pending.tasks[0].question, {
    text: "Do you approve?", options: ["Yes", "No"], time: 4, approval: false,
  });
  assert.equal(pending.tasks[0].reviewerAgent, "t12");
  assert.equal(board.tasks[0].reviewerAgent, null);
  const newQuestion = ask(pending, 1, "Are you sure?", [], 5);
  assert.deepEqual(reply(newQuestion, 1, 6).tasks[0], { ...linked.tasks[0], changedAt: 6 });
  const completed = move(pending, 1, "done", 7).tasks[0];
  assert.equal(completed.question, null);
  assert.equal(completed.previousStage, null);
});

test("Moving a waiting task clears its question and previous stage", () => {
  const board = add(emptyBoard(), { name: "Approval" }, 1);
  const pending = ask(board, 1, "Proceed?", ["Yes"], 2);
  assert.deepEqual(move(pending, 1, "waiting", 3).tasks[0].question, pending.tasks[0].question);
  for (const stage of ["plan", "in-progress", "review", "done"]) {
    const result = move(pending, 1, stage, 3);
    assert.equal(result.tasks[0].question, null);
    assert.equal(result.tasks[0].previousStage, null);
    assert.throws(() => reply(result, 1, 4), /has no open question/);
  }
});

test("A manually paused task returns to its prior stage after a reply", () => {
  const board = move(add(emptyBoard(), { name: "Approval" }, 1), 1, "review", 2);
  const pending = move(board, 1, "waiting", 3);
  assert.equal(pending.tasks[0].question, null);
  assert.equal(pending.tasks[0].previousStage, "review");
  const readValue = parse(write(move(pending, 1, "waiting", 4)));
  const withQuestion = ask(readValue, 1, "Proceed?", ["Yes"], 5);
  assert.deepEqual(reply(withQuestion, 1, 6).tasks[0], { ...board.tasks[0], changedAt: 6 });
  assert.throws(() => parse(write({
    ...pending, tasks: [{ ...pending.tasks[0], stage: "plan" }],
  })), /Invalid previous stage/);
});

test("A completed prerequisite can be reopened only when dependent tasks are in Plan", () => {
  const board = add(move(add(emptyBoard(), { name: "Prerequisite" }, 1), 1, "done", 2),
    { name: "Follow-up", dependsOn: [1] }, 3);
  assert.equal(move(board, 1, "plan", 4).tasks[0].stage, "plan");
  assert.equal(ask(board, 1, "Check again?", [], 4).tasks[0].stage, "waiting");
  for (const stage of ["in-progress", "review", "waiting", "done"]) {
    const advancing = move(board, 2, stage, 4);
    const error = { message: "Move T-2 to Plan first" };
    assert.throws(() => move(advancing, 1, "plan", 5), error);
    assert.throws(() => ask(advancing, 1, "Check again?", [], 5), error);
    assert.equal(move(advancing, 1, "done", 5).tasks[0].stage, "done");
  }
});

test("Undo history keeps up to ten steps and preserves earlier entries", () => {
  const empty = pastEntries();
  let steps = empty;
  let board = emptyBoard();
  for (let number = 1; number <= 12; number++) {
    steps = push(steps, board);
    board = add(board, { name: `Task ${number}` }, number);
  }
  assert.deepEqual(empty, []);
  assert.deepEqual(undoLast(empty), { pastEntries: [], board: null });
  assert.equal(steps.length, 10);
  assert.equal(undoLast(steps).board.lastNumber, 11);
  for (let number = 11; number >= 2; number--) {
    const result = undoLast(steps);
    assert.equal(result.board.lastNumber, number);
    steps = result.pastEntries;
  }
  assert.deepEqual(steps, []);
});

test("Reject writes over a corrupt or invalid board", async (t) => {
  const { project, path, folder } = await prepareProject(t);
  const invalidUtf8 = Buffer.concat([
    Buffer.from("{\"version\":1,\"lastNumber\":0,\"tasks\":[],\"ekBilgi\":\""),
    Buffer.from([0xff]),
    Buffer.from('"}\n'),
  ]);
  for (const content of ["{ invalid\n", "{\"version\":99}\n", "{\"version\":1,\"lastNumber\":0,\"tasks\":null}\n", invalidUtf8]) {
    await writeFile(path, content);
    await assert.rejects(command(project, "add", "Must not be saved"), (error) => {
      assert.equal(error.code, 1);
      assert.match(error.stderr, /^(The board|Unsupported board|Invalid board)[^\n]+\n$/);
      return true;
    });
    assert.deepEqual(await readFile(path), Buffer.from(content));
    assert.deepEqual(await readdir(folder), ["board.json"]);
  }
});

test("Reclaim stale locks and preserve tasks across twenty concurrent adds", async (t) => {
  const { project, folder, path } = await prepareProject(t);
  await writeFile(join(folder, "board.json.lock-stale"),
    JSON.stringify({ ticket: 1, time: Date.now() - 60_000 }));
  const names = Array.from({ length: 20 }, (_, i) => `Concurrent task ${i + 1}`);
  const results = await Promise.all(names.map((name) => command(project, "add", name)));
  const board = parse(await readFile(path, "utf8"));
  assert.equal(board.lastNumber, 20);
  assert.deepEqual(board.tasks.map((task) => task.number), names.map((_, i) => i + 1));
  assert.deepEqual(board.tasks.map((task) => task.name).sort(), [...names].sort());
  for (const [i, result] of results.entries()) {
    const task = board.tasks.find((task) => task.name === names[i]);
    assert.equal(result.stdout, `T-${task.number}\n`);
  }
  assert.deepEqual(await readdir(folder), ["board.json"]);
});

test("add --json returns only the saved new task", async (t) => {
  const { project, path } = await prepareProject(t);
  assert.equal((await command(project, "add", "Birinci")).stdout, "T-1\n");
  const { stdout } = await command(project, "add", "Second", "--json", "--dependencies", "1");
  const task = JSON.parse(stdout);
  assert.equal(task.number, 2);
  assert.equal(task.name, "Second");
  assert.deepEqual(parse(await readFile(path, "utf8")).tasks[1], task);
});

test("Wait on a recent empty lock and clean up stale partial locks", async (t) => {
  const { project, folder, path } = await prepareProject(t);
  const emptyLock = join(folder, "board.json.lock-empty");
  const partialLock = join(folder, "board.json.lock-partial");
  const previous = new Date(Date.now() - 60_000);
  await writeFile(emptyLock, "");
  await writeFile(partialLock, "{\"ticket\":");
  await utimes(partialLock, previous, previous);
  const addition = command(project, "add", "After the lock");
  try {
    const last = Date.now() + 5_000;
    while ((await readdir(folder)).includes("board.json.lock-partial")) {
      assert.ok(Date.now() < last, "The stale partial lock was not cleared in time");
      await wait(15);
    }
    await wait(60);
    await assert.rejects(readFile(path), { code: "ENOENT" });
    assert.equal(await readFile(emptyLock, "utf8"), "");
  } finally {
    try {
      await utimes(emptyLock, previous, previous);
    } finally {
      assert.equal((await addition).stdout, "T-1\n");
    }
  }
  assert.deepEqual(await readdir(folder), ["board.json"]);
});

test("Retry transient file errors and bound retries on a persistent error", async (t) => {
  const { project, path } = await prepareProject(t);
  const counter = join(project, "attempts.json");
  await writeFile(path, write(emptyBoard()));
  const load = `
    import fs from "node:fs";
    import { basename } from "node:path";
    import { syncBuiltinESMExports } from "node:module";
    const errors = {};
    const operations = [
      ["readFileSync", (path) => path === process.env.BOARD_PATH, "EACCES"],
      ["renameSync", (_, path) => path === process.env.BOARD_PATH, "EPERM"],
      ["unlinkSync", (path) => typeof path === "string" && basename(path).startsWith("board.json.lock-"), "EBUSY"],
    ];
    for (const [name, suitable, code] of operations) {
      const operation = fs[name];
      fs[name] = (...args) => {
        if (suitable(...args)) {
          errors[name] = (errors[name] ?? 0) + 1;
          if (errors[name] === 1 || (name === "readFileSync" && process.env.BOARD_PERSISTENT_ERROR === "1")) {
            throw Object.assign(new Error(code), { code: code });
          }
        }
        return operation(...args);
      };
    }
    syncBuiltinESMExports();
    process.on("exit", () => fs.writeFileSync(process.env.BOARD_COUNTER, JSON.stringify(errors)));
  `;
  const args = ["--import", "data:text/javascript," + encodeURIComponent(load),
    boardCommand, "--project", project, "add", "Retried task"];
  const env = { ...process.env, BOARD_PATH: path, BOARD_COUNTER: counter, BOARD_PERSISTENT_ERROR: "0" };
  assert.equal((await runScript(process.execPath, args, { env, timeout: 5_000 })).stdout, "T-1\n");
  const attempts = JSON.parse(await readFile(counter, "utf8"));
  for (const name of ["readFileSync", "renameSync", "unlinkSync"]) assert.ok(attempts[name] >= 2, name);
  await assert.rejects(runScript(process.execPath, args, {
    env: { ...env, BOARD_PERSISTENT_ERROR: "1" }, timeout: 5_000,
  }), { code: 1, stderr: "Board operation failed (EACCES)\n", stdout: "" });
  const persistent = JSON.parse(await readFile(counter, "utf8"));
  assert.equal(persistent.readFileSync, 5);
  assert.equal(parse(await readFile(path, "utf8")).lastNumber, 1);
});

test("Cleanup errors preserve success after the board has been saved", async (t) => {
  const { project, path } = await prepareProject(t);
  const counter = join(project, "cleanup.json");
  const load = `
    import fs from "node:fs";
    import { basename } from "node:path";
    import { syncBuiltinESMExports } from "node:module";
    const removals = new Set();
    fs.unlinkSync = (path) => {
      removals.add(basename(path));
      throw Object.assign(new Error("EBUSY"), { code: "EBUSY" });
    };
    syncBuiltinESMExports();
    process.on("exit", () => fs.writeFileSync(process.env.BOARD_COUNTER, JSON.stringify([...removals])));
  `;
  const { stdout, stderr } = await runScript(process.execPath, [
    "--import", "data:text/javascript," + encodeURIComponent(load),
    boardCommand, "--project", project, "add", "Saved task",
  ], { env: { ...process.env, BOARD_COUNTER: counter }, timeout: 5_000 });
  assert.equal(stdout, "T-1\n");
  assert.equal(stderr, "");
  assert.equal(parse(await readFile(path, "utf8")).tasks[0].name, "Saved task");
  const removals = JSON.parse(await readFile(counter, "utf8"));
  for (const pattern of [/^\.board-[a-f0-9-]+\.tmp$/, /^board\.json\.lock-/, /^\.board-lock-/]) {
    assert.ok(removals.some((name) => pattern.test(name)), String(pattern));
  }
});

test("The core parser and CLI read a valid board with a BOM", async (t) => {
  const { project, path } = await prepareProject(t);
  const board = add(emptyBoard(), { name: "Board with BOM" }, 1);
  const text = "\uFEFF" + write(board);
  await writeFile(path, text);
  assert.deepEqual(parse(text), board);
  assert.deepEqual(JSON.parse((await command(project, "list", "--json")).stdout), board);
  assert.equal((await command(project, "add", "New task")).stdout, "T-2\n");
  assert.deepEqual(parse(await readFile(path, "utf8")).tasks[0], board.tasks[0]);
});

test("CLI commands add, move, query, reply to and delete tasks", async (t) => {
  const { project } = await prepareProject(t);
  await command(project, "add", "Starting point", "--writer", "claude:sonnet",
    "--reviewer", "codex:gpt-6.2-sol");
  await command(project, "add", "Resume", "--dependencies", "1");
  await assert.rejects(command(project, "move", "2", "review"), { code: 1, stderr: "T-1 must finish first\n" });
  await command(project, "move", "1", "done");
  await command(project, "move", "2", "review");
  await runScript(process.execPath, [boardCommand, "link", "2", "writer", "--project", project], {
    env: { ...process.env, HC_TERMINAL_ID: "t34" },
  });
  await command(project, "ask", "2", "Is this suitable?", "--option", "Yes", "--option", "No");
  const pending = parse((await command(project, "list", "--json")).stdout);
  assert.deepEqual(pending.tasks[0].writer, { tool: "claude", model: "sonnet" });
  assert.deepEqual(pending.tasks[0].reviewer, { tool: "codex", model: "gpt-6.2-sol" });
  assert.equal(pending.tasks[1].writerAgent, "t34");
  assert.deepEqual(pending.tasks[1].question.options, ["Yes", "No"]);
  await command(project, "reply", "2");
  assert.match((await command(project, "list")).stdout, /T-2 \[Review\] Resume/);
  await command(project, "remove", "2");
  assert.equal(parse((await command(project, "list", "--json")).stdout).tasks.length, 1);
});

test("Handoff rejects a changed card under the lock", async (t) => {
  const { project } = await prepareProject(t);
  await command(project, "add", "Work");
  const handoff = (seen) => command(project, "operation", JSON.stringify({ name: "handoff", args: [1, null, "t5"], seen }));
  const seen = { writerAgent: null, reviewerAgent: null, stage: "plan" };
  for (const changedItem of [{ writerAgent: "t1" }, { reviewerAgent: "t2" }, { stage: "review" }]) {
    await assert.rejects(handoff({ ...seen, ...changedItem }), { stderr: "The card changed, try again\n" });
  }
  await handoff(seen);
  assert.equal(parse((await command(project, "list", "--json")).stdout).tasks[0].writerAgent, "t5");
});

test("A card changed after drop rejects the stale observed assignment", async (t) => {
  const { project } = await prepareProject(t);
  await command(project, "add", "Work");
  const seen = { writerAgent: null, reviewerAgent: null, stage: "plan" };
  await command(project, "move", "1", "in-progress");
  await assert.rejects(command(project, "operation", JSON.stringify({ name: "handoff", args: [1, null, "t5"], seen })),
    { stderr: "The card changed, try again\n" });
  assert.equal(parse((await command(project, "list", "--json")).stdout).tasks[0].writerAgent, null);
});

test("Question descriptions are optional, nonempty when present and compatible with older records", () => {
  const board = add(emptyBoard(), { name: "Work" }, 1);
  assert.equal(parse(write(ask(board, 1, "Continue?", [], 2, "t1", "Tests passed."))).tasks[0].question.description, "Tests passed.");
  assert.equal("description" in parse(write(ask(board, 1, "Continue?", [], 2))).tasks[0].question, false);
  assert.throws(() => ask(board, 1, "Continue?", [], 2, "t1", " "), { message: "Invalid question" });
});
