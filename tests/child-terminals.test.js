import { test } from "node:test";
import assert from "node:assert/strict";
import { agentTerminal, childTerminals } from "../agent-paddock/mods/agent-paddock/core/child-terminals.js";

const t = (address, parent, extra = {}) => ({ address, parent, die_with_parent: true, labels: {}, state: "live", ...extra });
const addresses = (list) => list.map((x) => x.address);

test("Collect child agents along the parent chain", () => {
  const list = [t("t1", null), t("t3", "t2"), t("t2", "t1"), t("t9", "t8")];
  assert.deepEqual(addresses(childTerminals(list, ["t1"], ["t1"])), ["t2", "t3"]);
});

test("Keep children with panes, space labels or outlive-parent and skip their descendants", () => {
  const list = [
    t("t2", "t1"), t("t3", "t2"),
    t("t4", "t1", { labels: { "herdr.space": "sp1" } }), t("t5", "t4"),
    t("t6", "t1", { die_with_parent: false }), t("t7", "t6"),
  ];
  assert.deepEqual(addresses(childTerminals(list, ["t1"], ["t1", "t2"])), []);
});

test("Skip finished child terminals and tolerate a parent cycle", () => {
  const list = [t("t1", "t3"), t("t2", "t1", { state: "exited" }), t("t3", "t2")];
  assert.deepEqual(addresses(childTerminals(list, ["t1"], ["t1"])), ["t3"]);
});

test("Target only live programs that report agent state", () => {
  const agent = { state: "live", status: "idle", program: { agent: true, shell: false } };
  assert.equal(agentTerminal(agent), true);
  assert.equal(agentTerminal({ ...agent, program: { agent: false, shell: true } }), false);
  assert.equal(agentTerminal({ ...agent, status: null }), false);
  assert.equal(agentTerminal({ ...agent, state: "finished" }), false);
  assert.equal(agentTerminal(undefined), false);
  assert.equal(agentTerminal({ ...agent, program: { key: "claude", agent: false, shell: false } }), true);
  assert.equal(agentTerminal({ ...agent, program: { key: "nvim", agent: false, shell: false } }), false);
});
