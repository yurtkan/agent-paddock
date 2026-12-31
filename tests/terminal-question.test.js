import assert from "node:assert/strict";
import test from "node:test";
import { terminalQuestion } from "../agent-paddock/mods/agent-paddock/core/terminal-question.js";

const record = (number, agent, writerAgent = null) => ({ path: "/project", task: { number, question: { agent }, writerAgent } });
const one = { pane: "p1", tab: "t1", terminal: "agent-1" };
const two = { pane: "p2", tab: "t1", terminal: "agent-2" };
const primary = record(1, "agent-1");
const secondary = record(2, "agent-2");
const select = (setting) => terminalQuestion({
  tab: "t1", panes: [one, two], tasks: [primary, secondary], ...setting,
});

test("Track the focused pane and changes to its terminal", () => {
  const shown = record(3, "child-agent");
  assert.deepEqual(select({ focusHandle: { pane: "p2" } }), { pane: "p2", record: secondary });
  assert.deepEqual(select({
    focusHandle: { pane: "p2", shown: "child-agent" }, tasks: [secondary, shown],
  }), { pane: "p2", record: shown });
  assert.deepEqual(select({ panes: [one, { ...two, focused: true }] }), { pane: "p2", record: secondary });
});

test("Prefer the zoomed pane over the previous pane when focus is unavailable", () => {
  assert.deepEqual(select({ panes: [one, { ...two, zoomed: true }], lastPane: "p1" }), {
    pane: "p2", record: secondary,
  });
});

test("Select the sole pane and use the writer address for an older question", () => {
  const previous = record(1, undefined, "agent-1");
  const another = { pane: "another", tab: "t2", terminal: "another-agent", focused: true };
  assert.deepEqual(select({ panes: [another, one], focusHandle: { pane: "another" }, tasks: [previous] }), {
    pane: "p1", record: previous,
  });
});

test("Hide questions targeting a different terminal", () => {
  const askedElsewhere = record(4, "agent-2", "agent-1");
  assert.deepEqual(select({ focusHandle: { pane: "p1" }, tasks: [askedElsewhere] }), { pane: "p1", record: null });
});

test("Retain the last pane while the reply input has focus", () => {
  assert.deepEqual(select({ lastPane: "p2", focusHandle: null }), { pane: "p2", record: secondary });
  assert.deepEqual(select({ lastPane: "old-pane", focusHandle: null }), { pane: undefined, record: null });
});
