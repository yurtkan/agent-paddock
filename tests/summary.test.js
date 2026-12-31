import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  agentTable, unlinkedAgents, waiting, pendingList, noCommits, GIT_STATE, GIT_LOG, parseGit, gitError, gitCommand, clearGit,
  hasRepository, programTool, schemaRows, allAgents, writerDistribution,
} from "../agent-paddock/mods/agent-paddock/core/summary.js";

const agent = (address, key, status) => ({ address, program: { key }, status });
const record = (number, fields) => ({ path: "/p", task: { number, stage: "in-progress", writer: null, writerAgent: null, reviewerAgent: null, question: null, previousStage: null, ...fields } });

const inPlace = (address, space, extra) => ({ address, space, program: { key: "claude" }, status: "working", ...extra });
const spaceList = new Map([["/p", ["s1"]], ["/q", ["s2"]]]);

test("One question suppresses the duplicate agent card and two questions remain separate", () => {
  const records = [
    record(1, { writerAgent: "t1", question: { time: 2 } }),
    record(2, { writerAgent: "t2", reviewerAgent: "t3", previousStage: "review", question: { time: 1, agent: "t3" } }),
    record(3, { writerAgent: "t9", question: { time: 3, agent: "t1" } }),
    record(4, { writerAgent: "t5", question: { time: 4, agent: null } }),
  ];
  const agentList = ["t1", "t2", "t3"].map((a) => inPlace(a, "s1", { status: "blocked" }))
    .concat(inPlace("t5", "s2", { status: "blocked" }));
  const list = pendingList(records, agentList, spaceList);
  // t5 belongs to another project, so a question in /p does not suppress its card.
  assert.deepEqual(list.map((b) => (b.kind === "question" ? `T-${b.task.number}` : b.agent.address)), ["T-2", "T-1", "T-3", "T-4", "t2", "t5"]);
});

test("Child agents follow parent links and appear once per address", () => {
  const terminal = (address, parent, extra) => ({ address, parent, state: "live", status: "working", ...extra });
  const list = allAgents([inPlace("t1", "s1")], [
    terminal("t1", null), terminal("t2", "t1", { status: "blocked" }), terminal("t3", "t2"),
    terminal("t4", "t1", { state: "finished" }), terminal("t5", "t1", { status: null }), terminal("t6", "missing"),
    terminal("t7", "shell"), terminal("t8", "t9"), terminal("t9", "t8"),
  ], new Map([["shell", "s2"]]));
  assert.deepEqual(list.map((a) => [a.address, a.space, a.open]), [
    ["t1", "s1", "t1"], ["t2", "s1", "t1"], ["t3", "s1", "t1"], ["t7", "s2", "shell"],
  ]);
});

test("Flow links only agents in the task's project and omits managers for unassigned tasks", () => {
  const agentList = [inPlace("m", "s1"), inPlace("y", "s1", { parent: "m" }), inPlace("z", "s2", { parent: "m" }), inPlace("b", "s1")];
  const rows = schemaRows([record(1, { writerAgent: "y", reviewerAgent: "z" }), record(2, { writerAgent: "z" })], agentList, spaceList);
  assert.deepEqual(rows.map((s) => [s.writer?.address, s.reviewer?.address, s.manager?.address]),
    [["y", undefined, "m"], [undefined, undefined, undefined]]);
  assert.deepEqual(unlinkedAgents(rows, agentList).map((a) => a.address), ["z", "b"]);
});

test("Waits under a minute read just now", () => {
  assert.equal(waiting(20_000), "just now");
  assert.equal(waiting(4 * 60_000), "waiting 4m");
});

test("Git status stays in the project, excludes .herdr and reports empty history separately", (t) => {
  const root = mkdtempSync(join(tmpdir(), "summary-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bottom = join(root, "bottom");
  mkdirSync(join(bottom, ".herdr"), { recursive: true });
  const git = (cwd, args) => spawnSync("git", ["--no-optional-locks", "-C", cwd, "-c", "user.name=t", "-c", "user.email=t@t", ...args], { encoding: "utf8" });
  assert.equal(gitError(git(root, GIT_STATE).stderr), null);
  git(root, ["init", "-q"]);
  writeFileSync(join(bottom, "a"), "a");
  writeFileSync(join(bottom, ".herdr", "board.json"), "{}");
  writeFileSync(join(root, "outside"), "x");
  const once = git(bottom, GIT_STATE).stdout;
  assert.equal(noCommits(once), true);
  assert.equal(parseGit(once, "").changedItem, 1);
  git(root, ["add", "outside"]);
  git(root, ["commit", "-qm", "dis"]);
  const after = git(bottom, GIT_STATE).stdout;
  assert.equal(noCommits(after), false);
  assert.equal(parseGit(after, git(bottom, GIT_LOG).stdout).commit, null);
  assert.deepEqual(gitError("fatal: detected dubious ownership"), { error: true });
});

test("Remove a project's Git cache after its pending command finishes", () => {
  const cache = new Map([["/a", {}], ["/b", { loading: true }], ["/c", {}]]);
  clearGit(cache, ["/c"]);
  assert.deepEqual([...cache.keys()], ["/b", "/c"]);
  cache.get("/b").loading = false;
  clearGit(cache, ["/c"]);
  assert.deepEqual([...cache.keys()], ["/c"]);
});

test("Group agents by tool and state", () => {
  assert.equal(programTool({ key: "antigravity" }), "agy");
  assert.equal(programTool(null), null);
  const table = agentTable([agent("t1", "claude", "working"), agent("t2", "codex", "blocked")]);
  assert.deepEqual(table.map((s) => s.tool), ["claude", "codex", "agy"]);
  assert.equal(table[0].cells.working[0].address, "t1");
  assert.equal(table[1].cells.blocked[0].address, "t2");
  assert.equal(agentTable([agent("t9", "aider", "idle")]).at(-1).tool, "other");
});

test("Writer shares use open tasks", () => {
  const records = [
    record(1, { writer: { tool: "claude" }, writerAgent: "t1" }),
    record(2, { writer: { tool: "claude" } }),
    record(3, { writer: { tool: "codex" } }),
    record(4, { writer: { tool: "agy" }, stage: "done", writerAgent: "t2" }),
    record(5, {}),
  ];
  assert.deepEqual(writerDistribution(records), [{ tool: "claude", number: 2, ratio: 2 / 3 }, { tool: "codex", number: 1, ratio: 1 / 3 }]);
  assert.deepEqual(writerDistribution([]), []);
});

test("Git parsing returns the branch, changed file count and latest commit", () => {
  assert.deepEqual(parseGit("## main...origin/main [ahead 1]\n M a.js\n?? b.js\n", "1700000000\tSayfa: a\tb\n"),
    { branch: "main", changedItem: 2, commit: { time: 1700000000000, message: "Sayfa: a\tb" } });
  assert.deepEqual(parseGit("## No commits yet on trial\n", ""), { branch: "trial", changedItem: 0, commit: null });
  assert.equal(parseGit("## HEAD (no branch)\n", "").branch, null);
});

test("Git uses a fixed locale and hides the row when Git is missing", () => {
  assert.deepEqual(gitCommand("macos", ["log"]), ["env", ["LC_ALL=C", "LANGUAGE=C", "git", "log"]]);
  assert.deepEqual(gitCommand("windows", ["log"]), ["git", ["log"]]);
  assert.equal(gitError("env: git: No such file or directory", 127), null);
});

test("Detect ancestor repositories even when .git is unreadable", async () => {
  const read = (files) => async (p) => {
    if (files[p] === Error) throw new Error("cannot read");
    return files[p] ?? null;
  };
  assert.equal(await hasRepository("C:\\a\\b", read({})), false);
  // Ignore trailing separators and look up ancestors through the drive root.
  assert.equal(await hasRepository("C:\\a\\b\\", read({ "C:/.git/HEAD": "ref" })), true);
  assert.equal(await hasRepository("/a/b", read({ "/a/.git": "gitdir: x" })), true);
  assert.equal(await hasRepository("/a/b", read({ "/a/b/.git/HEAD": Error })), true);
});
