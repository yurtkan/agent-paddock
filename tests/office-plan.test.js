import { test } from "node:test";
import assert from "node:assert/strict";
import {
  emptyDesk, stateCounts, characterLook, position, HALLWAY_Y, roomZone, officeAgents, officeBubble, scale, sharedRoomWidth, lastReader, draftKey,
  isDraftCleared, overflowing, assignSeats, walkPath,
} from "../agent-paddock/mods/agent-paddock/core/office-plan.js";

const PROJECTS = [{ path: "/a", spaceList: ["s1"] }, { path: "/b", spaceList: ["s2"] }];
const agent = (address, status = "working", extra = {}) => ({ address, status, space: "s1", ...extra });
const record = (extra, path = "/a") => ({ path, task: { stage: "in-progress", question: null, writerAgent: null, reviewerAgent: null, ...extra } });
const room = (list) => Object.fromEntries(list.map((x) => [x.agent.address, x.zone]));

test("Seat working, idle, waiting and reviewing agents in their corresponding zones", () => {
  const list = officeAgents(
    [agent("t1"), agent("t2", "idle"), agent("t3", "done"), agent("t4", "blocked"), agent("t5"), agent("t6", "idle"),
      agent("t7", "working", { space: "s2" }), agent("t8", "working", { space: "missing" })],
    [record({ question: { agent: "t5" } }), record({ stage: "review", reviewerAgent: "t6" })],
    PROJECTS,
  );
  assert.deepEqual(room(list), {
    t1: roomZone("/a"), t2: "break", t3: "break", t4: "reception", t5: "reception", t6: "review", t7: roomZone("/b"),
  });
  assert.deepEqual(stateCounts(list), { blocked: 2, working: 2, done: 1, idle: 2 });
});

test("Other projects' questions cannot move agents, parent agents manage and addresses determine order", () => {
  const list = officeAgents(
    [agent("t10", "working", { parent: "t2" }), agent("t2")],
    [record({ question: { agent: "t2" } }, "/b")],
    PROJECTS,
  );
  assert.deepEqual(list.map((x) => [x.agent.address, x.state, x.manager]), [["t2", "working", true], ["t10", "working", false]]);
});

const x = (address, zone = "break") => ({ agent: { address }, zone });
const places = (lookupMap) => Object.fromEntries([...lookupMap].map(([a, y]) => [a, y.slot]));

test("Keep an agent's seat when nothing changes", () => {
  const first = assignSeats([x("t1"), x("t2"), x("t3")]);
  assert.deepEqual(places(first), { t1: 0, t2: 1, t3: 2 });
  // t0 takes the seat vacated by t1. t2 and t3 stay seated.
  const after = assignSeats([x("t0"), x("t2"), x("t3")], first);
  assert.deepEqual(places(after), { t2: 1, t3: 2, t0: 0 });
});

test("Fill vacancies with overflow agents before newcomers and keep occupied seats", () => {
  const first = assignSeats(["t1", "t2", "t3", "t4", "t5", "t6", "t7"].map((a) => x(a)));
  assert.deepEqual(overflowing(first, "break"), ["t5", "t6", "t7"]);
  const after = assignSeats(["t0", "t1", "t3", "t4", "t5", "t6", "t7"].map((a) => x(a)), first);
  assert.equal(after.get("t5").slot, 1);
  assert.equal(after.get("t4").slot, 3);
  assert.deepEqual(overflowing(after, "break"), ["t6", "t7", "t0"]);
  assert.equal(emptyDesk(after, "break"), null);
  assert.equal(emptyDesk(after, "review"), 0);
});

test("Assign a new seat when an agent changes zones", () => {
  const first = assignSeats([x("t1"), x("t2")]);
  const after = assignSeats([x("t1", "review"), x("t2")], first);
  assert.deepEqual([after.get("t1"), after.get("t2")], [{ zone: "review", slot: 0 }, { zone: "break", slot: 1 }]);
});

test("Walk through the hallway with no zero-length steps", () => {
  const desk = position({ zone: roomZone("/b"), slot: 0 }, ["/a", "/b"]);
  const breakArea = position({ zone: "break", slot: 0 }, ["/a", "/b"]);
  assert.deepEqual(walkPath(desk, breakArea), [{ x: desk.x, y: HALLWAY_Y }, { x: breakArea.x, y: HALLWAY_Y }, breakArea]);
  assert.deepEqual(walkPath({ x: 10, y: HALLWAY_Y }, { x: 10, y: 184 }), [{ x: 10, y: 184 }]);
});

test("Key office drafts by project, task, question time and agent", () => {
  const question = (path, number, time) => ({ path, task: { number, question: { time } } });
  const first = draftKey(question("/a", 1, 5), "t1");
  assert.equal(first, draftKey(question("/a", 1, 5), "t1"));
  for (const another of [draftKey(question("/b", 1, 5), "t1"), draftKey(question("/a", 2, 5), "t1"),
    draftKey(question("/a", 1, 6), "t1"), draftKey(question("/a", 1, 5), "t2")]) assert.notEqual(another, first);
  assert.equal(draftKey(null, "t1"), null);
  const sent = { key: first, text: "yes" };
  assert.equal(isDraftCleared({ key: first, text: "yes" }, sent), true);
  assert.equal(isDraftCleared({ key: first, text: "yes, but" }, sent), false);
  assert.equal(isDraftCleared({ key: "another", text: "yes" }, sent), false);
});

test("Serialize reads and coalesce rapid selections to the latest one", async () => {
  const starting = [];
  const finish = [];
  const applied = [];
  const request = lastReader((a) => new Promise((completed) => { starting.push(a); finish.push(() => completed(a)); }));
  const apply = (s) => applied.push(s);
  const tick = () => new Promise((t) => setImmediate(t));
  request("t1", apply);
  request("t2", apply);
  request("t3", apply);
  assert.deepEqual(starting, ["t1"]);
  finish[0]();
  await tick();
  assert.deepEqual(starting, ["t1", "t3"]);
  finish[1]();
  await tick();
  assert.deepEqual(applied, ["t3"]);
  // Clearing selection discards the in-flight result.
  request("t4", apply);
  request(null, apply);
  finish[2]();
  await tick();
  assert.deepEqual([starting.length, applied.length], [3, 1]);
});

test("Skip a queued read after hiding the screen or changing selection", async () => {
  const starting = [];
  const finish = [];
  let visible = true;
  let selected = "t1";
  const request = lastReader(
    (a) => new Promise((completed) => { starting.push(a); finish.push(() => completed(a)); }),
    (a) => visible && selected === a,
  );
  const tick = () => new Promise((t) => setImmediate(t));
  request("t1", () => {});
  selected = "t2";
  request("t2", () => {});
  visible = false;
  finish[0]();
  await tick();
  assert.deepEqual(starting, ["t1"]);
  // Returning to the screen starts a new read.
  visible = true;
  request("t2", () => {});
  assert.deepEqual(starting, ["t1", "t2"]);
});

test("Place project rooms at the left and use the largest scale that fits", () => {
  assert.equal(position({ zone: roomZone("/a"), slot: 0 }, ["/a"]).x, 36);
  assert.equal(scale(384, 1558, 996), 4);
  assert.equal(scale(384, 1558 - 356, 996), 3);
  assert.equal(scale(384, 1400, 800), 3.5);
  assert.equal(scale(384, 1000, 700), 2.5);
  assert.equal(scale(640, 1200, 700), 2);
});

test("Shared zones use prototype spacing and keep overflow agents in the list", () => {
  assert.deepEqual(position({ zone: "review", slot: 1 }, []), { x: 76, y: 184 });
  assert.deepEqual(position({ zone: "reception", slot: 1 }, []), { x: 200, y: 208 });
  assert.deepEqual(position({ zone: "break", slot: 1 }, []), { x: 318, y: 190 });
  const slots = assignSeats(["t1", "t2", "t3", "t4", "t5"].map((a) => x(a, "review")));
  assert.deepEqual(overflowing(slots, "review"), ["t5"]);
  assert.deepEqual(position(slots.get("t3"), []), { x: 28, y: 209 });
});

test("Derive hair and skin from the displayed agent name", () => {
  assert.deepEqual(characterLook("manager"), { hair: 0, skin: 0, fringe: 1 });
  assert.deepEqual(characterLook("writer-2"), { hair: 3, skin: 2, fringe: 0 });
});

test("Show the approval bubble for an open approval question from review", () => {
  const approval = record({ stage: "waiting", previousStage: "review", question: { agent: "t1", options: ["Onayla", "Send back"] } });
  const [person] = officeAgents([agent("t1", "idle")], [approval], PROJECTS);
  assert.equal(officeBubble(person), "done-bubble");
  for (const change of [{ previousStage: "in-progress" }, { stage: "in-progress" }, { question: null }]) {
    assert.equal(officeBubble({ ...person, question: { task: { ...approval.task, ...change } } }), "question-bubble");
  }
  assert.equal(officeBubble({ ...person, agent: agent("t1", "done"), question: null }), "question-bubble");
  assert.equal(officeBubble({ state: "done", question: null }), null);
});

test("Distribute the three shared zones across a wide scene", () => {
  const rooms = ["/a", "/b", "/c", "/d"];
  assert.equal(sharedRoomWidth(rooms.length), 512 / 3);
  assert.deepEqual(position({ zone: "review", slot: 2 }, rooms), { x: 124, y: 184 });
  assert.deepEqual(position({ zone: "reception", slot: 0 }, rooms), { x: 199, y: 208 });
  assert.deepEqual(position({ zone: "break", slot: 0 }, rooms), { x: 373, y: 190 });
});
