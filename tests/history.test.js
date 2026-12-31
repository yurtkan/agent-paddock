import { test } from "node:test";
import assert from "node:assert/strict";
import { History, inOrder } from "../agent-paddock/mods/agent-paddock/core/history.js";

test("Record writes in arrival order per project and continue after a failure", async () => {
  const pastEntries = new History();
  let drop;
  const wait = new Promise((r) => { drop = r; });
  const write = (identity, once) => inOrder("/p", async () => {
    await once;
    pastEntries.add({ path: "/p", identity });
  });
  const jobs = [write("yavas", wait), inOrder("/p", async () => { throw new Error("x"); }), write("fast")];
  // Other projects can proceed independently.
  await inOrder("/q", async () => pastEntries.add({ path: "/q", identity: "q" }));
  drop();
  await assert.rejects(jobs[1]);
  await Promise.all([jobs[0], jobs[2]]);
  assert.deepEqual(pastEntries.steps.map((a) => a.identity), ["q", "yavas", "fast"]);
});

test("Transient failures preserve history and board changes invalidate only that project's steps", async () => {
  const pastEntries = new History();
  for (const [path, identity] of [["/p", "1"], ["/q", "2"], ["/p", "3"]]) pastEntries.add({ path, identity });
  pastEntries.add({ path: "/p" });
  const ids = () => pastEntries.steps.map((a) => a.identity);
  await assert.rejects(pastEntries.undoLast("/p", async () => { throw new Error("Could not acquire board lock"); }));
  assert.deepEqual(ids(), ["1", "2", "3"]);
  assert.equal(await pastEntries.undoLast("/p", async (a) => assert.equal(a.identity, "3")), true);
  assert.deepEqual(ids(), ["1", "2"]);
  await assert.rejects(pastEntries.undoLast("/p", async () => { throw new Error("The board changed in the meantime"); }));
  assert.deepEqual(ids(), ["2"]);
  assert.equal(await pastEntries.undoLast("/p", async () => assert.fail()), false);
});

test("Pruning removes only the missing step", async () => {
  const pastEntries = new History();
  for (const identity of ["1", "2"]) pastEntries.add({ path: "/p", identity });
  await assert.rejects(pastEntries.undoLast("/p", async () => { throw new Error("This step can no longer be undone"); }));
  assert.deepEqual(pastEntries.steps.map((a) => a.identity), ["1"]);
});
