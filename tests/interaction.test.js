import { test } from "node:test";
import assert from "node:assert/strict";
import { linkError, shouldClear, formProject, closedItems, taskRequest, requestJob, Drafts } from "../agent-paddock/mods/agent-paddock/core/interaction.js";

test("Reply drafts are keyed by question identity", () => {
  const drafts = new Drafts();
  const task = (number, time) => ({ number, question: { time } });
  let n = 0;
  const install = (g) => drafts.install("/p", g, () => ({ n: ++n }));
  assert.ok(install(task(1, 10)) && install(task(2, 10)));
  assert.equal(install(task(1, 10)), false);
  assert.notEqual(drafts.take("/p", task(1, 10)), drafts.take("/p", task(2, 10)));
  // A new question on the same task does not inherit the draft.
  assert.equal(drafts.take("/p", task(1, 11)), null);
  assert.equal(drafts.take("/p", { number: 1, question: null }), null);
});

test("Task requests capture the clicked project and reuse the open form", () => {
  const request = taskRequest("next", "/p", "k1");
  assert.deepEqual(request, { name: "next", path: "/p", identity: "k1" });
  assert.equal(requestJob(request, false), "next");
  assert.equal(requestJob(request, true), "focusItem");
  assert.equal(requestJob(taskRequest("undoLast", null, "k2"), true), "undoLast");
  assert.equal(requestJob(null, false), null);
});

test("Linking an agent revalidates project membership and the observed assignment", () => {
  const task = { number: 2, stage: "plan", writerAgent: null, dependsOn: [1] };
  const board = { tasks: [{ number: 1, stage: "plan", dependsOn: [] }, task] };
  const state = { renderedWriter: null, isAgentInProject: true, isWriterLive: false, drag: false };
  assert.equal(linkError(board, 2, state), null);
  assert.match(linkError(board, 9, state), /no longer exists/);
  assert.match(linkError(board, 2, { ...state, isAgentInProject: false }), /not in this task/);
  assert.match(linkError(board, 2, { ...state, renderedWriter: "t1" }), /agent changed/);
  assert.match(linkError(board, 2, { ...state, drag: true }), /T-1 must be done first/);
  assert.match(linkError(board, 2, { ...state, drag: true, isWriterLive: true }), /already has an agent/);
});

test("A vanished request project cannot fall back to another project", () => {
  assert.equal(formProject("/b", ["/a", "/b"], "/a"), "/b");
  assert.equal(formProject("/missing", ["/a"], "/a"), null);
  assert.equal(formProject(null, ["/a", "/b"], "/b"), "/b");
  assert.equal(formProject(null, ["/a"], null), "/a");
});

test("Drop drafts for closed questions and keep drafts for unreadable projects", () => {
  const task = { number: 1, question: { time: 5 } };
  const isOpen = JSON.stringify(["/a", 1, 5]);
  const closed = JSON.stringify(["/a", 2, 5]);
  const unread = JSON.stringify(["/b", 1, 5]);
  const data = { state: "full", tasks: [{ path: "/a", task }], errors: [{ path: "/b" }] };
  assert.deepEqual(closedItems([isOpen, closed, unread], data, ["/a", "/b"]), [closed]);
  assert.deepEqual(closedItems([closed], data, []), []);
  assert.deepEqual(closedItems([closed], { ...data, state: "loading" }, ["/a"]), []);
});

test("Clear the input only when it still contains the sent text", () => {
  assert.equal(shouldClear(" Yes ", " Yes "), true);
  assert.equal(shouldClear("Yes ", "Yes"), false);
  assert.equal(shouldClear("Yes, but", "Yes"), false);
  assert.equal(shouldClear(undefined, "Yes"), false);
});
