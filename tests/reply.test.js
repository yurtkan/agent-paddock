import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Mock the Herdr and project modules.
const h = globalThis.paddockMock = {};
const moduleSource = (names) => "data:text/javascript," + encodeURIComponent(
  names.map((name) => `export const ${name} = (...a) => globalThis.paddockMock.${name}(...a);`).join("\n"));
const mocks = {
  herdr: moduleSource(["agents", "hc", "panes", "readTextFile", "setShared", "shared", "spaces", "terminals",
    "watchFolder", "window", "checking", "exec", "appHome", "openOverlay", "closeOverlay", "run", "focused", "settings"]),
  "./project.js": moduleSource(["findProject", "localSpaces", "goToScreen", "selectProject", "activeScreen", "listState", "projects", "selectedProject"]),
  "../screens/notification.js": "data:text/javascript," + encodeURIComponent(
    ["SUBMISSION", "CLOSED", "METRICS", "DRAFT"].map((name) => `export const NOTIFICATION_${name} = "${name}";`).join("\n")),
};
registerHooks({
  resolve: (name, context, next) => (Object.hasOwn(mocks, name)
    ? { url: mocks[name], shortCircuit: true } : next(name, context)),
});
const { findAgent, linkedAgentState, replyQuestion, projectAgentTerminals } = await import("../agent-paddock/mods/agent-paddock/shared/reply.js");
const { resumeRoles } = await import("../agent-paddock/mods/agent-paddock/core/resume.js");
const { emptyBoard, add, ask, write } = await import("../agent-paddock/mods/agent-paddock/core/board.js");

let board = add(emptyBoard(), { name: "Work", writer: { tool: "claude", model: "default" } }, 1);
board = ask(board, 1, "Is it ready?", [], 2, "t1");
const task = board.tasks[0];
// Context with no deadline.
const cx = { sleep: () => new Promise(() => {}) };

const agent = (address, parent) => ({ address, parent, state: "live", status: "idle", program: { key: "claude" } });
const spaces = [{ id: "s1", tabs: [{ id: "a" }] }, { id: "s2", tabs: [{ id: "b" }] }];
const sent = [];
const repository = new Map();
Object.assign(h, {
  agents: () => [],
  spaces: () => spaces,
  localSpaces: () => spaces,
  findProject: () => ({ spaceList: ["s1"] }),
  panes: () => [{ terminal: "t1", tab: "a" }],
  terminals: () => [agent("t1")],
  shared: (a) => repository.get(a),
  setShared: (a, d) => repository.set(a, d),
  readTextFile: async () => write(board),
  hc: async (args) => { sent.push(args); return { code: 0, stderr: "" }; },
});

test("Concurrent replies send once and release the lock on failure", async () => {
  const access = { change: async () => ({}) };
  const results = await Promise.allSettled([1, 2].map(() => replyQuestion(cx, access, "/p", task, "Yes")));
  assert.deepEqual(results.map((s) => s.status), ["fulfilled", "rejected"]);
  assert.match(results[1].reason.message, /already being sent/);
  assert.equal(sent.length, 1);

  const hc = h.hc;
  h.hc = async () => ({ code: 1, stderr: "failed" });
  await assert.rejects(replyQuestion(cx, access, "/p", task, "Yes"), /failed/);
  h.hc = hc;
  await replyQuestion(cx, access, "/p", task, "Yes");
  assert.equal(sent.length, 2);
});

test("Project membership comes from the nearest ancestor with a pane", () => {
  // t1 in s1 launched t2 in s2. t3 is a child of t2 without a pane.
  h.panes = () => [{ terminal: "t1", tab: "a" }, { terminal: "t2", tab: "b" }];
  h.terminals = () => [agent("t1"), agent("t2", "t1"), agent("t3", "t2"), agent("t4", "t1")];
  assert.deepEqual(projectAgentTerminals("/p").map((a) => a.address), ["t1", "t4"]);
});

test("A reply lock lasts 90 seconds and only its owner can release it", async (t) => {
  h.panes = () => [{ terminal: "t1", tab: "a" }];
  h.terminals = () => [agent("t1")];
  const access = { change: async () => ({}) };
  const key = JSON.stringify(["/p", task.number, task.question.time]);
  const hc = h.hc;
  t.after(() => { h.hc = hc; repository.clear(); });
  let now = 1_000_000;
  t.mock.method(Date, "now", () => now);
  let finish;
  h.hc = () => new Promise((r) => { finish = r; });
  const first = replyQuestion(cx, access, "/p", task, "Yes");
  while (!finish) await new Promise(setImmediate);
  now += 89_000;
  await assert.rejects(replyQuestion(cx, access, "/p", task, "Yes"), /already being sent/);
  // A new send can acquire an expired lock. The old owner cannot clear it.
  const next = { owner: "another-owner", time: now };
  repository.set("agent-paddock.replyLock", { [key]: next });
  finish({ code: 0, stderr: "" });
  await first;
  assert.deepEqual(repository.get("agent-paddock.replyLock"), { [key]: next });
  // A lock abandoned when the app closes expires after 90 seconds.
  now += 90_000;
  h.hc = hc;
  await replyQuestion(cx, access, "/p", task, "Yes");
});

test("After a timeout the first retry warns and the second sends", async (t) => {
  const hc = h.hc;
  t.after(() => { h.hc = hc; repository.clear(); });
  repository.clear();
  let submission = 0;
  h.hc = () => { submission++; return new Promise(() => {}); };
  const access = { change: async () => ({}) };
  const timeout = { sleep: async () => {} };
  const reply = (context) => replyQuestion(context, access, "/p", task, "Yes");
  await assert.rejects(reply(timeout), /check the terminal/);
  await assert.rejects(reply(cx), /Click again to send anyway/);
  assert.equal(submission, 1);
  // A second timeout warns before sending again.
  await assert.rejects(reply(timeout), /check the terminal/);
  await assert.rejects(reply(cx), /Click again/);
  h.hc = async () => { submission++; return { code: 0, stderr: "" }; };
  await reply(cx);
  assert.equal(submission, 3);
  assert.deepEqual(repository.get("agent-paddock.replyUnknown"), {});
});

test("A permission prompt prevents sending and leaves the question open", async (t) => {
  const { hc, panes, terminals } = h;
  t.after(() => { Object.assign(h, { hc, panes, terminals }); repository.clear(); });
  repository.clear();
  h.panes = () => [{ terminal: "t1", tab: "a" }];
  h.terminals = () => [{ ...agent("t1"), status: "blocked" }];
  let submission = 0;
  let writing = 0;
  h.hc = async () => { submission++; return { code: 0, stderr: "" }; };
  const access = { change: async () => { writing++; return {}; } };
  await assert.rejects(replyQuestion(cx, access, "/p", task, "Yes"), /permission prompt/);
  assert.deepEqual([submission, writing], [0, 0]);
  assert.deepEqual(repository.get("agent-paddock.replyLock"), {});
});

test("hc exit code 9 indicates a permission prompt", async (t) => {
  const { hc } = h;
  t.after(() => { h.hc = hc; repository.clear(); });
  repository.clear();
  h.hc = async () => ({ code: 9, stderr: "blocked" });
  let writing = 0;
  await assert.rejects(replyQuestion(cx, { change: async () => { writing++; } }, "/p", task, "Yes"), /permission prompt/);
  assert.equal(writing, 0);
});

test("Project agent records identify the terminal to open", async (t) => {
  const { panes, terminals } = h;
  t.after(() => { Object.assign(h, { panes, terminals }); });
  const { projectAgent } = await import("../agent-paddock/mods/agent-paddock/shared/reply.js");
  h.panes = () => [{ terminal: "t1", tab: "a" }];
  h.terminals = () => [agent("t1"), agent("t3", "t1")];
  assert.equal(projectAgent("/p", "t3").open, "t1");
});

test("The expected agent address guards against assignment changes", async (t) => {
  const hc = h.hc;
  t.after(() => { h.hc = hc; repository.clear(); });
  repository.clear();
  h.panes = () => [{ terminal: "t1", tab: "a" }];
  h.terminals = () => [agent("t1")];
  let submission = 0;
  h.hc = async () => { submission++; return { code: 0, stderr: "" }; };
  const access = { change: async () => ({}) };
  await assert.rejects(replyQuestion(cx, access, "/p", task, "Yes", "t2"), /The task moved to another agent/);
  assert.equal(submission, 0);
  assert.deepEqual(repository.get("agent-paddock.replyLock"), {});
  await replyQuestion(cx, access, "/p", task, "Yes", "t1");
  assert.equal(submission, 1);
});

test("A displayed card cannot send to an agent linked after it was drawn", async (t) => {
  const { hc, panes, terminals, readTextFile } = h;
  t.after(() => { Object.assign(h, { hc, panes, terminals, readTextFile }); repository.clear(); });
  repository.clear();
  h.panes = () => [{ terminal: "t1", tab: "a" }, { terminal: "t2", tab: "a" }];
  h.terminals = () => [agent("t1"), agent("t2")];
  const current = { ...task, writerAgent: "t2", question: { ...task.question, agent: null } };
  h.readTextFile = async () => write({ ...board, tasks: [current] });
  let submission = 0;
  h.hc = async () => { submission++; return { code: 0, stderr: "" }; };
  const access = { change: async () => ({}) };
  await assert.rejects(replyQuestion(cx, access, "/p", task, "Yes", "t1"), /The task moved to another agent/);
  await assert.rejects(replyQuestion(cx, access, "/p", task, "Yes", null), /The task moved to another agent/);
  assert.equal(submission, 0);
  await replyQuestion(cx, access, "/p", task, "Yes", "t2");
  assert.equal(submission, 1);
});

test("A live agent in another project blocks startup but does not count as a resume role", (t) => {
  const { panes, terminals } = h;
  t.after(() => { Object.assign(h, { panes, terminals }); });
  h.panes = () => [{ terminal: "t1", tab: "a" }, { terminal: "t2", tab: "b" }];
  h.terminals = () => [agent("t1"), agent("t2"), agent("t3", "t2")];
  assert.equal(linkedAgentState("/p", "t1"), "project");
  assert.equal(linkedAgentState("/p", "t2"), "another");
  assert.equal(linkedAgentState("/p", "t3"), "another");
  assert.equal(linkedAgentState("/p", "t4"), null);
  assert.deepEqual(resumeRoles({ ...task, writerAgent: "t2" }, findAgent), []);
  assert.deepEqual(resumeRoles({ ...task, writerAgent: "t4" }, findAgent), ["writer"]);
});

test("The search command closes an existing overlay instead of opening a second one", async (t) => {
  const { openSearch, searchOpen, onSearchClosed } = await import("../agent-paddock/mods/agent-paddock/shared/git.js");
  const created = [];
  const closed = [];
  const session = new Map();
  globalThis.sessionStorage = {
    getItem: (k) => session.get(k) ?? null,
    setItem: (k, v) => session.set(k, v),
    removeItem: (k) => session.delete(k),
  };
  h.openOverlay = (spec) => { created.push(spec); return `search-${created.length}`; };
  h.closeOverlay = (id) => closed.push(id);
  t.after(() => { delete globalThis.sessionStorage; delete h.openOverlay; delete h.closeOverlay; });

  session.set("agent-paddock.searchWindow", "old-id");
  openSearch();
  assert.equal(searchOpen(), "search-1");
  assert.equal(created[0].props.component, "search");
  openSearch();
  assert.deepEqual(closed, ["search-1"]);
  assert.equal(created.length, 1);
  assert.equal(searchOpen(), null);
  openSearch();
  onSearchClosed("search-1");
  assert.equal(searchOpen(), "search-2");
  onSearchClosed("search-2");
  assert.equal(searchOpen(), null);
});

test("Search defers notification cards until they can be measured and positioned", async (t) => {
  const { Notifications } = await import("../agent-paddock/mods/agent-paddock/shared/notifications.js");
  const previous = { ...h };
  const opening = [];
  const closed = [];
  const session = new Map([["agent-paddock.searchWindow", JSON.stringify({ id: "lookup", last: Date.now() + 10000 })]]);
  globalThis.sessionStorage = { getItem: (k) => session.get(k) ?? null, removeItem: (k) => session.delete(k) };
  globalThis.window = { viewport_size: () => ({ width: 1100, height: 700 }) };
  Object.assign(h, {
    window: () => ({ visible: true }),
    settings: () => ({ zoom: 1 }),
    activeScreen: () => "usage",
    selectedProject: () => null,
    focused: () => null,
    projects: () => [{ path: "/p", name: "Proje", spaceList: ["s1"] }],
    openOverlay: (spec) => { opening.push(spec); return `notification-${opening.length}`; },
    closeOverlay: (id) => closed.push(id),
  });
  t.after(() => {
    for (const k of Object.keys(h)) if (!Object.hasOwn(previous, k)) delete h[k];
    Object.assign(h, previous);
    delete globalThis.sessionStorage;
    delete globalThis.window;
    repository.clear();
  });

  const notifications = new Notifications();
  notifications.access = { sync() {}, read: () => ({ state: "full", tasks: [{ path: "/p", task }] }) };
  notifications.tick(cx);
  assert.equal(opening.length, 0);
  session.set("agent-paddock.searchWindow", JSON.stringify({ id: "lookup", last: Date.now() - 1 }));
  notifications.tick(cx);
  assert.equal(session.has("agent-paddock.searchWindow"), false);
  assert.equal(opening[0].props.contentHeight, null);
  assert.equal(opening[0].width, 400);
  assert.equal(opening[0].height, undefined);
  repository.set("METRICS", { example: opening[0].props.example, height: 140, error: null });
  notifications.tick(cx);
  assert.deepEqual(opening[1].at, { x: 688, y: 548 });
  assert.equal(opening[1].kind, "window");
  assert.deepEqual(closed, ["notification-1"]);
  notifications.tick(cx);
  assert.equal(opening.length, 2);
});
