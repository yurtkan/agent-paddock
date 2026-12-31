import assert from "node:assert/strict";
import { test } from "node:test";
import { splitAgent, awaitingApproval, terminalCandidates, terminalDecision } from "../agent-paddock/mods/agent-paddock/core/task-state.js";
import { emptyBoard, add, ask, move } from "../agent-paddock/mods/agent-paddock/core/board.js";

const inReview = () => move(move(add(emptyBoard(), { name: "Work", writer: { tool: "claude", model: "default" } }, 1),
  1, "in-progress", 2), 1, "review", 3);

test("Approval requires an approval request originating in review", () => {
  const task = (board) => board.tasks[0];
  assert.equal(awaitingApproval(task(move(inReview(), 1, "waiting", 4))), true);
  const unmarked = ask(inReview(), 1, "Do you approve?", ["Onayla", "Send back"], 4);
  assert.equal(unmarked.tasks[0].question.approval, false);
  assert.equal(awaitingApproval(task(unmarked)), false); // new question uses the explicit approval flag
  delete unmarked.tasks[0].question.approval;
  assert.equal(awaitingApproval(task(unmarked)), true); // older record
  assert.equal(awaitingApproval(task(ask(inReview(), 1, "Run the tests?", ["Approve and run"], 4))), false);
  assert.equal(awaitingApproval(task(ask(inReview(), 1, "Is this suitable?", ["Yes"], 4, undefined, undefined, true))), true);
  assert.equal(awaitingApproval(task(ask(inReview(), 1, "Run the command?", ["Yes", "No"], 4))), false);
  assert.equal(awaitingApproval(task(ask(inReview(), 1, "Which branch?", [], 4))), false);
  assert.equal(awaitingApproval(task(inReview())), false);
});

test("A question shows only the asking agent's terminal", () => {
  const task = { question: { agent: "d" }, writerAgent: "y", reviewerAgent: "d" };
  assert.deepEqual(terminalCandidates(task), ["d"]);
  assert.deepEqual(terminalCandidates({ ...task, question: null }), ["y", "d"]);
  assert.deepEqual(terminalCandidates({ question: null, writerAgent: null, reviewerAgent: null }), []);
});

test("Split view prefers the selected card, waiting agent, working agent and then the empty state", () => {
  const agentList = { y: { status: "working" }, b: { status: "blocked" }, empty: { status: "idle" } };
  const agent = (_path, address) => agentList[address] ?? null;
  const record = (writerAgent, stage = "in-progress", question = null) => ({ path: "/p", task: { stage, question, writerAgent, reviewerAgent: null } });
  const pendingItems = [{ kind: "question", ...record("b", "waiting", { agent: "b" }) }];
  const tasks = [record("empty"), record("y")];
  assert.equal(splitAgent({ card: record("y"), pendingItems, tasks, agent }), agentList.y);
  assert.equal(splitAgent({ card: record("closed"), pendingItems, tasks, agent }), agentList.b);
  assert.equal(splitAgent({ card: null, pendingItems: [], tasks, agent }), agentList.y);
  assert.equal(splitAgent({ card: null, pendingItems: [], tasks: [record("empty"), record("y", "done")], agent }), null);
});

test("Hide the split terminal and restore focus when another agent is focused", () => {
  assert.deepEqual(terminalDecision("a", "b", undefined, undefined), { focusItem: true, show: null });
  assert.deepEqual(terminalDecision("a", "a", "a", "b"), { focusItem: false, show: "a" });
  assert.deepEqual(terminalDecision("a", "c", "a", "a"), { focusItem: true, show: null });
  assert.deepEqual(terminalDecision("a", "c", "a", "c"), { focusItem: false, show: null });
  assert.deepEqual(terminalDecision("a", null, "a", "c"), { focusItem: true, show: "a" });
  assert.deepEqual(terminalDecision(null, "c", "a", "c"), { focusItem: false, show: null });
});
