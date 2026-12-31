import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { search, notificationHidden, notificationPlacement, lastSelection, questionIdentity } from "../agent-paddock/mods/agent-paddock/core/speed.js";
import { agentArgv, parseSettings, taskDefaults } from "../agent-paddock/mods/agent-paddock/core/settings.js";
import { resumeRoles, sessionRecord, sessionArgv, boardState, resumeArgv } from "../agent-paddock/mods/agent-paddock/core/resume.js";
import { mergeKeys } from "../agent-paddock/mods/agent-paddock/core/keys.js";

const UUID = "6743832a-88e1-4094-9178-b968ac2d52c9";

test("Turkish search matches all four I forms, accents and task number aliases", () => {
  const task = { name: "T-12 \u00c7IKI\u015e \u0130ncele", bottom: "Task · Measurement", match: "T12 T 12" };
  const agent = { name: "I\u015f\u0131k", bottom: "Agent" };
  const list = [task, agent];
  assert.deepEqual(search(list, "  t12 \u00e7\u0131k\u0131\u015f \u0130NCELE MEASUREMENT"), [task]);
  assert.deepEqual(search(list, "i\u015fik"), [agent]);
  assert.deepEqual(search(list, "T-12 \u0131s\u0131k"), []);
  assert.deepEqual(search(list, ""), list);
});

test("Only the relevant screen, project or terminal suppresses notifications", () => {
  const target = { path: "/one", address: "t2" };
  assert.equal(notificationHidden("overview", "/two", target), true);
  assert.equal(notificationHidden("tasks", "/one", target), true);
  assert.equal(notificationHidden("office", null, target), true);
  assert.equal(notificationHidden("tasks", "/two", target), false);
  assert.equal(notificationHidden("terminal", "/one", target, "t1"), false);
  assert.equal(notificationHidden("terminal", "/one", target, "t2"), true);
  const task = { number: 1, question: { time: 1234, text: "Continue?" } };
  assert.notEqual(questionIdentity("/one", task), questionIdentity("/two", task));
  assert.notEqual(questionIdentity("/one", task), questionIdentity("/one", { ...task, question: { ...task.question, time: 1235 } }));
});

test("Notification width is capped and the card sits 12 px from the lower right", () => {
  assert.deepEqual(notificationPlacement({ width: 1100, height: 700 }, 1, 140),
    { width: 400, maxHeight: 676, at: { x: 688, y: 548 } });
  assert.deepEqual(notificationPlacement({ width: 360, height: 320 }, 1, 510),
    { width: 336, maxHeight: 296, at: { x: 12, y: 12 } });
  assert.deepEqual(notificationPlacement({ width: 1200, height: 900 }, 1.5, 200).at, { x: 582, y: 582 });
  assert.equal(notificationPlacement({ width: 24, height: 120 }, 1, 20), null);
});

test("Restore the last screen and fall back to all projects when one closed", () => {
  const screens = ["overview", "office"];
  assert.deepEqual(lastSelection("office", "/project", screens, true), { screen: "office", path: "/project" });
  assert.deepEqual(lastSelection("office", "/project", screens, false), { screen: "office", path: null });
  assert.deepEqual(lastSelection("previous", null, screens, false), { screen: "overview", path: null });
});

test("Settings reject invalid command, flag and model inputs", () => {
  const a = parseSettings("{\"writer\":{\"tool\":\"agy\",\"model\":\"gemini-3.1-pro\"},\"instructions\":\"  Run tests.  \"}");
  assert.equal(a.instructions, "  Run tests.  ");
  assert.equal(taskDefaults(a).reviewer.tool, "codex");
  assert.deepEqual(agentArgv(["agy"], "agy", a.writer.model), ["agy", "--model", "gemini-3.1-pro"]);
  for (const text of [
    '{"argv":["sh"]}', "{\"writer\":{\"tool\":\"sh\",\"model\":\"x\"}}",
    "{\"writer\":{\"tool\":\"codex\",\"model\":\"--enable\"}}", "{\"writer\":{\"tool\":\"agy\",\"model\":\"x y\"}}",
    "{\"writer\":{\"tool\":\"agy\",\"model\":\"x/y\"}}", "{\"reviewer\":{\"tool\":\"claude\",\"model\":\"x\",\"flag\":\"-p\"}}",
    "{\"instructions\":[]}", 'null', '{',
  ]) assert.throws(() => parseSettings(text));
  assert.deepEqual(parseSettings(null), {});
});

test("Instructions reject hidden Unicode and control characters while preserving valid text", () => {
  const text = "  Check the criteria.\r\n\tNew line 😀\n";
  assert.equal(parseSettings(JSON.stringify({ instructions: text })).instructions, text);
  assert.equal(parseSettings(JSON.stringify({ instructions: " \t\n " })).instructions, "");
  for (const character of ["\u0000", "\u000b", "\u001b", "\u007f", "\u0085", "\u009f", "\u202e",
    "\u200d", "\ufeff", "\ue000", "\u{f0000}", "\ud800", "\udfff", "\u0378", "\u{10ffff}"]) {
    assert.throws(() => parseSettings(JSON.stringify({ instructions: `before${character}after` })), /plain text/);
  }
});

test("Instructions reject default-ignorables and Unicode separators except a single FE0F", () => {
  const setting = (instructions) => parseSettings(JSON.stringify({ instructions }));
  for (const character of ["\u{e0100}", "\u{e01ef}", "\u034f", "\u115f", "\u3164", "\u180b", "\u2028", "\u2029", "\ufe0f\ufe0f"]) {
    assert.throws(() => setting(`before${character}after`), /plain text/);
  }
  const instructions = "⚙️ Save settings. ☀️";
  assert.equal(setting(instructions).instructions, instructions);
});

test("Resume uses the correct role, tool, address and verified session", () => {
  const task = { number: 2, stage: "review", writer: { tool: "claude" }, writerAgent: "t1",
    reviewer: { tool: "codex" }, reviewerAgent: "t3", dependsOn: [1], criteria: [{ name: "Tests passed", completed: true }],
    writerSession: { address: "t1", tool: "claude", identity: UUID } };
  assert.deepEqual(resumeRoles(task, (a) => a === "t1"), ["reviewer"]);
  assert.deepEqual(resumeRoles({ ...task, stage: "done" }, () => false), []);
  assert.equal(sessionRecord(task, "writer"), UUID);
  assert.equal(sessionRecord({ ...task, writerAgent: "t2" }, "writer"), null);
  assert.deepEqual(resumeArgv(["claude"], "claude", UUID), ["claude", "--resume", UUID]);
  assert.deepEqual(resumeArgv(["codex", "-m", "gpt"], "codex", UUID), ["codex", "resume", "-m", "gpt", UUID]);
  assert.deepEqual(resumeArgv(["agy"], "agy", UUID), ["agy", "--conversation", UUID]);
  assert.equal(resumeArgv(["codex"], "codex", "--last"), null);
  assert.equal(sessionArgv(["agy", "--conversation=" + UUID], "agy"), true);
  assert.equal(sessionArgv(["codex", "resume"], "codex"), true);
  assert.equal(sessionArgv(["claude", "--model", "sonnet"], "claude"), false);
  assert.equal(sessionArgv(["codex", "-c", "sandbox_mode=workspace-write"], "codex"), false);
  assert.match(boardState(task, { tasks: [{ number: 1, name: "Prerequisite", stage: "done" }] }, "en"),
    /review\n- \[x\] Tests passed\nDependency T-1: Prerequisite \(done\)/);
});

test("Package shortcuts preserve global and terminal bindings", () => {
  const existing = { global: { "cmd-k": "app.palette" }, terminal: { "ctrl-k": "terminal" } };
  const { result, skipped } = mergeKeys(existing, {
    "layout:agent-paddock": { "cmd-k": "agent-paddock.search", "ctrl-shift-k": "agent-paddock.search" },
    "mod:agent-paddock": { "ctrl-k": "agent-paddock.search" },
  });
  assert.deepEqual(result.global, existing.global);
  assert.deepEqual(result.terminal, existing.terminal);
  assert.deepEqual(result["layout:agent-paddock"], { "ctrl-shift-k": "agent-paddock.search" });
  assert.equal(skipped.length, 2);
});

const board = fileURLToPath(new URL("../agent-paddock/mods/agent-paddock/tools/board.mjs", import.meta.url));
test("Settings writes check the prior text and preserve corrupt files and symlinks", (t) => {
  const path = mkdtempSync(join(tmpdir(), "agent-paddock-p7-"));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  const file = join(path, ".herdr", "settings.json");
  const settingsData = { instructions: "Check the criteria." };
  const write = (previous) => execFileSync(process.execPath, [board, "--project", path, "write-settings",
    JSON.stringify({ settingsData, previous })], { stdio: "pipe" });
  write(null);
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), settingsData);
  assert.throws(() => write(null), /settings changed/);
  writeFileSync(file, "{");
  assert.throws(() => write("{"), /Invalid JSON/);
  assert.equal(readFileSync(file, "utf8"), "{");
  const target = join(path, "target");
  mkdirSync(target);
  rmSync(file);
  symlinkSync(target, file, "junction");
  assert.throws(() => write(null), /symbolic links/);
});

test("Only the terminal linked to a task can save its session", (t) => {
  const path = mkdtempSync(join(tmpdir(), "agent-paddock-p7-"));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  const command = (address, ...args) => execFileSync(process.execPath, [board, "--project", path, ...args],
    { encoding: "utf8", stdio: "pipe", env: { ...process.env, HC_TERMINAL_ID: address } });
  command("t2", "add", "Follow-up task", "--writer", "claude:sonnet");
  command("t2", "link", "1", "writer");
  assert.throws(() => command("t9", "session", "1", "writer", UUID), /agent linked/);
  command("t2", "session", "1", "writer", UUID);
  assert.equal(sessionRecord(JSON.parse(command("t2", "list", "--json")).tasks[0], "writer"), UUID);
});
