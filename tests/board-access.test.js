import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { shellPath } from "../agent-paddock/mods/agent-paddock/core/shell.js";
import { unlink, link, emptyBoard, parse, handoff, add, markCriterion, ask, answerQuestion, write } from "../agent-paddock/mods/agent-paddock/core/board.js";

const boardCommand = fileURLToPath(new URL("../agent-paddock/mods/agent-paddock/tools/board.mjs", import.meta.url));
const runScript = promisify(execFile);

// Each test uses temporary project and home directories.
async function setup(t) {
  const [project, home] = await Promise.all(["project", "home"].map((name) => mkdtemp(join(tmpdir(), `agent-paddock-${name}-`))));
  t.after(() => Promise.all([project, home].map((k) => rm(k, { recursive: true, force: true }))));
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  delete env.HC_TERMINAL_ID;
  const command = (args, extra = {}) => runScript(process.execPath, [boardCommand, "--project", project, ...args], { env: { ...env, ...extra }, timeout: 15_000 });
  const text = () => readFile(join(project, ".herdr", "board.json"), "utf8");
  return {
    project, home, command, text,
    // Inject one file failure by wrapping node:fs.
    invalid: async (code, args) => {
      const file = join(home, "fault-injection.mjs");
      await writeFile(file, `import fs from "node:fs";\nimport { syncBuiltinESMExports } from "node:module";\n${code}\nsyncBuiltinESMExports();\n`);
      return command(args, { NODE_OPTIONS: `--import ${pathToFileURL(file)}` });
    },
    operation: async (name, ...args) => JSON.parse((await command(["operation", JSON.stringify({ name, args })])).stdout),
    undoLast: async (identity) => JSON.parse((await command(["undo", identity])).stdout),
    board: async () => parse(await text()),
  };
}
const names = async (o) => (await o.board()).tasks.map((g) => g.name);
const error = (message) => (e) => e.stderr.includes(message);

test("Apply operations under the lock and return the digest and new task number", async (t) => {
  const o = await setup(t);
  const addition = await o.operation("add", { name: "One" });
  assert.equal(addition.number, 1);
  assert.match(addition.identity, /^[0-9a-f-]{36}$/);
  const moving = await o.operation("move", 1, "review");
  assert.deepEqual(Object.keys(moving).sort(), ["digest", "identity"]);
  assert.equal((await o.board()).tasks[0].stage, "review");
});

test("Reject invalid or unauthorized operations before creating a folder", async (t) => {
  const o = await setup(t);
  for (const name of ["emptyBoard", "constructor", "toString", "write"]) await assert.rejects(o.operation(name), error("not allowed"));
  await assert.rejects(o.operation("move", 9, "done"), error("T-9 not found"));
  await assert.rejects(stat(join(o.project, ".herdr")), { code: "ENOENT" });
});

const undoFiles = async (o) => readdir(join(o.home, ".agent-paddock", "undo")).catch(() => []);

test("Undo follows write order and preserves the task number counter", async (t) => {
  const o = await setup(t);
  const one = await o.operation("add", { name: "One" });
  const two = await o.operation("add", { name: "Two" });
  await o.undoLast(two.identity);
  assert.deepEqual(await names(o), ["One"]);
  assert.equal((await o.board()).lastNumber, 2);
  // The previous step remains undoable after the task counter advances.
  await o.undoLast(one.identity);
  assert.deepEqual(await names(o), []);
  assert.equal((await o.board()).lastNumber, 2);
  assert.equal((await o.operation("add", { name: "Three" })).number, 3);
});

test("Store undo records by operation ID and verify matching path and digest", async (t) => {
  const o = await setup(t);
  const another = await setup(t);
  const step = await o.operation("add", { name: "Us" });
  const file = join(o.home, ".agent-paddock", "undo", `${step.identity}.json`);
  const record = JSON.parse(await readFile(file, "utf8"));
  assert.deepEqual(Object.keys(record).sort(), ["digest", "path", "previous"]);
  assert.equal(record.digest, step.digest);
  assert.deepEqual(parse(record.previous).tasks, []);
  // An identical board has a different operation ID.
  await another.operation("add", { name: "Us" });
  await writeFile(join(another.home, ".agent-paddock", "undo", `${step.identity}.json`), JSON.stringify(record));
  await assert.rejects(another.undoLast(step.identity), error("belongs to another board"));
  await o.command(["add", "Someone else"]);
  await assert.rejects(o.undoLast(step.identity), error("The board changed in the meantime"));
  assert.deepEqual(await names(o), ["Us", "Someone else"]);
  await assert.rejects(o.undoLast("../x"), error("Invalid undo ID"));
});

test("Answering a question creates no undo record", async (t) => {
  const o = await setup(t);
  await o.command(["add", "Work"]);
  await o.command(["ask", "1", "Is it ready?"]);
  const { time, text } = (await o.board()).tasks[0].question;
  const reply = await o.operation("answerQuestion", 1, time, text);
  assert.equal(reply.identity, undefined);
  assert.equal((await o.board()).tasks[0].question, null);
  assert.deepEqual(await undoFiles(o), []);
});

test("Keep at most twenty undo steps per project and report a pruned step", async (t) => {
  const o = await setup(t);
  const first = await o.operation("add", { name: "First" });
  for (let i = 0; i < 22; i++) await o.operation("add", { name: `G${i}` });
  assert.equal((await undoFiles(o)).length, 20);
  await assert.rejects(o.undoLast(first.identity), error("This step can no longer be undone"));
  // A second project sharing the same home cannot prune the first project's history.
  const secondary = await setup(t);
  const env = { HOME: o.home, USERPROFILE: o.home };
  await secondary.command(["operation", JSON.stringify({ name: "add", args: [{ name: "Another" }] })], env);
  assert.equal((await undoFiles(o)).length, 21);
});

test("Changing only the task counter invalidates undo", async (t) => {
  const o = await setup(t);
  const one = await o.operation("add", { name: "One" });
  await o.command(["add", "Temporary"]);
  await o.command(["remove", "2"]);
  await assert.rejects(o.undoLast(one.identity), error("The board changed in the meantime"));
});

test("Support a new operation followed by consecutive undos", async (t) => {
  const o = await setup(t);
  const one = await o.operation("add", { name: "One" });
  const two = await o.operation("add", { name: "Two" });
  await o.undoLast(two.identity);
  const end = await o.operation("add", { name: "Three" });
  await o.undoLast(end.identity);
  await o.undoLast(one.identity);
  assert.deepEqual(await names(o), []);
});

test("Concurrent writes can be undone in sequence through the end of history", async (t) => {
  for (let kind = 0; kind < 3; kind++) {
    const o = await setup(t);
    const one = await o.operation("add", { name: "One" });
    const [two, end, undo] = await Promise.allSettled([
      o.operation("add", { name: "Two" }), o.operation("add", { name: "Three" }), o.undoLast(one.identity),
    ]);
    if (undo.status === "rejected") assert.ok(undo.reason.stderr.includes("The board changed in the meantime"), undo.reason.stderr);
    const ids = { Two: two.value.identity, Three: end.value.identity };
    for (const name of (await names(o)).reverse()) await o.undoLast(ids[name] ?? one.identity);
    assert.deepEqual(await names(o), []);
    assert.deepEqual(await undoFiles(o), []);
  }
});

test("A failed undo record write leaves the operation successful", async (t) => {
  const o = await setup(t);
  await mkdir(join(o.home, ".agent-paddock"));
  await writeFile(join(o.home, ".agent-paddock", "undo"), "not a folder");
  const result = await o.operation("add", { name: "One" });
  assert.equal(result.identity, undefined);
  assert.deepEqual(await names(o), ["One"]);
});

test("A failed board write neither saves nor prunes undo history", async (t) => {
  const o = await setup(t);
  for (let i = 0; i < 20; i++) await o.operation("add", { name: `G${i}` });
  const once = (await undoFiles(o)).sort();
  await assert.rejects(o.invalid(`const original = fs.renameSync;
fs.renameSync = (a, b) => { if (String(b).endsWith("board.json")) throw Object.assign(new Error("x"), { code: "EIO" }); return original(a, b); };`,
  ["operation", JSON.stringify({ name: "add", args: [{ name: "Cannot write" }] })]), error("EIO"));
  assert.deepEqual((await undoFiles(o)).sort(), once);
});

test("Undo succeeds even if its record cannot be removed", async (t) => {
  const o = await setup(t);
  const one = await o.operation("add", { name: "One" });
  await o.invalid(`const original = fs.unlinkSync;
fs.unlinkSync = (a) => { if (String(a).endsWith("${one.identity}.json")) throw Object.assign(new Error("x"), { code: "EIO" }); return original(a); };`,
  ["undo", one.identity]);
  assert.deepEqual(await names(o), []);
  assert.equal((await undoFiles(o)).length, 1);
});

test("Concurrent writers preserve both changes", async (t) => {
  const o = await setup(t);
  await Promise.all(Array.from({ length: 6 }, (_, i) => [
    o.operation("add", { name: `app-${i}` }),
    o.command(["add", `cli-${i}`]),
  ]).flat());
  const board = await o.board();
  assert.equal(board.tasks.length, 12);
  assert.equal(board.lastNumber, 12);
});

test("Operations reject a corrupt board", async (t) => {
  const o = await setup(t);
  await o.operation("add", { name: "One" });
  await writeFile(join(o.project, ".herdr", "board.json"), "{");
  await assert.rejects(o.operation("add", { name: "Two" }), error("invalid JSON"));
  assert.equal(await o.text(), "{");
});

test("Ask records the caller address and accepts older question records", async (t) => {
  const o = await setup(t);
  await o.command(["add", "Work"]);
  await o.command(["ask", "1", "Is it ready?"], { HC_TERMINAL_ID: "t7" });
  assert.equal((await o.board()).tasks[0].question.agent, "t7");
  await o.command(["ask", "1", "Are you sure?"]);
  const board = await o.board();
  assert.equal(board.tasks[0].question.agent, null);
  delete board.tasks[0].question.agent;
  assert.doesNotThrow(() => parse(write(board)));
});

test("An answer preserves a newer question", () => {
  const board = ask(add(emptyBoard(), { name: "Work" }, 1), 1, "One?", [], 2);
  assert.equal(answerQuestion(board, 1, 2, "Another?", 3), board);
  assert.equal(answerQuestion(board, 1, 9, "One?", 3), board);
  assert.equal(answerQuestion(board, 1, 2, "One?", 3).tasks[0].question, null);
});

test("Unlink, handoff and criterion completion update the expected fields", () => {
  let board = add(emptyBoard(), { name: "Work", criteria: [{ name: "Test", completed: false }] }, 1);
  board = link(link(board, 1, "writer", "t1", 2), 1, "reviewer", "t2", 3);
  const detached = parse(write(unlink(board, 1, "writer", 4))).tasks[0];
  assert.deepEqual([detached.writerAgent, detached.reviewerAgent], [null, "t2"]);
  const handoffRecord = handoff(board, 1, { tool: "codex", model: "m" }, null, 4).tasks[0];
  assert.deepEqual([handoffRecord.writer.tool, handoffRecord.writerAgent], ["codex", null]);
  assert.equal(handoff(board, 1, null, "t9", 4).tasks[0].writerAgent, "t9");
  assert.equal(markCriterion(board, 1, 0, "Test", true, 4).tasks[0].criteria[0].completed, true);
  assert.throws(() => markCriterion(board, 1, 0, "Another", true, 4), /The criteria changed/);
});

test("Quote Unix paths and reject unsupported Windows characters", async () => {
  const path = "/tmp/a'b $(echo x) `y` \"z\" %P%";
  const { stdout } = await runScript("/bin/sh", ["-c", `printf %s ${shellPath(path, "macos")}`]).catch((e) => {
    if (e.code === "ENOENT") return { stdout: path };
    throw e;
  });
  assert.equal(stdout, path);
  assert.equal(shellPath("C:\\Projects\\a b", "windows"), '"C:\\Projects\\a b"');
  for (const invalid of ['"', "%", "$", "`"]) assert.throws(() => shellPath(`C:\\a${invalid}`, "windows"), /cannot be safely written/);
});

test("Trailing Windows backslashes preserve the closing quote", () => {
  assert.equal(shellPath("C:\\", "windows"), '"C:\\\\"');
  assert.equal(shellPath("C:\\a b\\", "windows"), '"C:\\a b\\\\"');
  assert.equal(shellPath("C:\\a", "windows"), '"C:\\a"');
});
