// Compute office zones, seats and walking paths.
// One world unit is one pixel in a source sprite.
import { awaitingApproval } from "./task-state.js";
import { inProject } from "./summary.js";

/** Visible seats per room, review area, reception and break area. */
export const CAPACITY = 4;
export const ROOM_WIDTH = 128;
export const SCENE_HEIGHT = 226;
export const HALLWAY_Y = 134;
/** Reserve enough width for shared rooms when there are few projects. */
export const MIN_ROOM_COUNT = 3;

export const SHARED_SLOT_GAP = { review: 48, reception: 44, break: 30 };

export function characterLook(name) {
  const codes = [...name].map((c) => c.charCodeAt(0));
  const digest = codes.reduce((s, c) => s * 3 + c, 0);
  const n = Number.isFinite(digest) ? digest : codes.reduce((s, c) => (s * 3 + c) % 30, 0);
  return { hair: n % 5, skin: n % 3, fringe: n % 2 };
}

export const roomZone = (path) => `room:${path}`;

/** Keep agents in visible projects and order them by address. */
export function officeAgents(agentList, records, projects) {
  const ancestors = new Set(agentList.map((a) => a.parent).filter(Boolean));
  const list = [];
  for (const agent of agentList) {
    const project = projects.find((p) => inProject(agent, p.spaceList));
    if (!project) continue;
    const boardEntries = records.filter((k) => k.path === project.path);
    const question = boardEntries.find((k) => k.task.question && (k.task.question.agent ?? k.task.writerAgent) === agent.address) ?? null;
    const review = boardEntries.find((k) => k.task.stage === "review" && k.task.reviewerAgent === agent.address) ?? null;
    const task = question ?? review
      ?? boardEntries.find((k) => k.task.stage !== "done" && (k.task.writerAgent === agent.address || k.task.reviewerAgent === agent.address))
      ?? null;
    const state = question || agent.status === "blocked" ? "blocked"
      : agent.status === "working" || agent.status === "done" ? agent.status : "idle";
    const zone = state === "blocked" ? "reception"
      : review ? "review"
        : state === "working" ? roomZone(project.path) : "break";
    list.push({ agent, path: project.path, zone, question, task, state, manager: ancestors.has(agent.address) });
  }
  return list.sort((a, b) => a.agent.address.localeCompare(b.agent.address, "en", { numeric: true }));
}

/** Keep visible seats in the same zone. Give vacancies to overflow agents before new arrivals. */
export function assignSeats(list, previous = new Map()) {
  const slots = new Map();
  const full = new Map();
  const inZone = (zone) => full.get(zone) ?? full.set(zone, new Set()).get(zone);
  const previousSlot = (x) => {
    const e = previous.get(x.agent.address);
    return e?.zone === x.zone ? e.slot : Infinity;
  };
  const seat = (x, slot) => {
    inZone(x.zone).add(slot);
    slots.set(x.agent.address, { zone: x.zone, slot });
  };
  const pending = [];
  for (const x of list) {
    if (previousSlot(x) < CAPACITY) seat(x, previousSlot(x));
    else pending.push(x);
  }
  // Treat equal infinite ranks as ties so new arrivals retain their order.
  for (const x of pending.sort((a, b) => previousSlot(a) - previousSlot(b) || 0)) {
    let slot = 0;
    while (inZone(x.zone).has(slot)) slot++;
    seat(x, slot);
  }
  return slots;
}

/** Addresses of overflow agents in seating order. */
export const overflowing = (slots, zone) => [...slots]
  .filter(([, y]) => y.zone === zone && y.slot >= CAPACITY)
  .sort((a, b) => a[1].slot - b[1].slot)
  .map(([address]) => address);

/** First free desk, or null if the room is full. */
export function emptyDesk(slots, zone) {
  const full = new Set([...slots.values()].filter((y) => y.zone === zone).map((y) => y.slot));
  for (let i = 0; i < CAPACITY; i++) if (!full.has(i)) return i;
  return null;
}

/** Left edge of room i. */
export const roomX = (i) => i * ROOM_WIDTH;

/** Top-left corner of the desk. */
export const deskPosition = (room, slot) => ({ x: roomX(room) + (slot % 2 ? 74 : 18), y: slot < 2 ? 46 : 89 });

export const sharedRoomWidth = (projectCount) => Math.max(MIN_ROOM_COUNT, projectCount) * ROOM_WIDTH / 3;

export function officeBubble({ state, question }) {
  if (state !== "blocked") return null;
  const task = question?.task;
  return task?.question && awaitingApproval(task)
    ? "done-bubble" : "question-bubble";
}

/** Center of the sprite's feet. Rooms follow project display order. */
export function position({ zone, slot }, rooms) {
  const z = sharedRoomWidth(rooms.length);
  if (zone === "review" || zone === "reception") {
    const review = zone === "review";
    const range = SHARED_SLOT_GAP[zone];
    const rowCapacity = 1 + Math.floor((z - 28 - 16) / range);
    const firstOrder = slot < rowCapacity;
    const x = (review ? 0 : z) + 28 + (slot % rowCapacity) * range;
    const y = review ? (firstOrder ? 184 : 209) : (firstOrder ? 208 : 178);
    return { x: Math.round(x), y };
  }
  if (zone === "break") return { x: Math.round(2 * z + 32 + slot * SHARED_SLOT_GAP.break), y: 190 };
  const room = Math.max(0, rooms.indexOf(zone.slice("room:".length)));
  return { x: roomX(room) + (slot % 2 ? 92 : 36), y: slot < 2 ? 70 : 113 };
}

/** Walk down to the hallway, along it, then up to the seat. Skip zero-length steps. */
export function walkPath(from, to) {
  const steps = [{ x: from.x, y: HALLWAY_Y }, { x: to.x, y: HALLWAY_Y }, to];
  let last = from;
  return steps.filter((a) => {
    const different = a.x !== last.x || a.y !== last.y;
    last = a;
    return different;
  });
}

/** Count agents by state. */
export function stateCounts(list) {
  const counts = { blocked: 0, working: 0, done: 0, idle: 0 };
  for (const x of list) counts[x.state]++;
  return counts;
}

/** Use the largest sprite scale that fits. Scroll below scale 2. */
export function scale(sceneEn, areaWidth, areaHeight) {
  return [4, 3.5, 3, 2.5].find((k) => sceneEn * k <= areaWidth && SCENE_HEIGHT * k <= areaHeight) ?? 2;
}

/** A draft belongs to the project, task, question timestamp and agent. */
export const draftKey = (question, address) => (question?.task.question
  ? JSON.stringify([question.path, question.task.number, question.task.question.time, address]) : null);

/** Clear only the draft that still matches the sent text. */
export const isDraftCleared = (currentValue, sent) =>
  currentValue.key === sent.key && currentValue.text === sent.text;

/** Keep at most one read active and coalesce pending requests. Validate a queued read before starting and discard stale results. A null request cancels the queued read. */
export function lastReader(read, valid = () => true) {
  let requested = null;
  let running = false;
  return async (key, apply) => {
    requested = key;
    if (running || key === null) return;
    running = true;
    try {
      let readValue;
      do {
        readValue = requested;
        if (!valid(readValue)) break;
        const result = await read(readValue);
        if (requested === readValue) apply(result);
      } while (requested !== null && requested !== readValue);
    } finally {
      running = false;
    }
  };
}

// Share furniture dimensions between the sprite generator and the expanded scene.
const BOOK = ["#b5483f", "#4d8396", "#d0b25e", "#d8d6c6", "#5c8f62"];

export const officeBoard = (r, x, y, w, h, c) => {
  r(x, y, w, h, c);
  for (let q = 0; q < h; q += 6) {
    r(x, y + q, w, 1, "#00000026");
    for (let s = q % 12 ? 8 : 26; s < w; s += 36) r(x + s, y + q, 1, 6, "#00000026");
  }
};
export const officePlanter = (r, bx, x, y) => {
  bx(x, y, 7, 6, "#9a5a3c", "#bb7450");
  r(x - 2, y - 7, 4, 5, "#3e7a4c");
  r(x + 5, y - 8, 4, 6, "#3e7a4c");
  r(x + 2, y - 11, 3, 10, "#58a068");
  r(x - 1, y - 4, 9, 3, "#4c8d5b");
};
const shelf = (r, bx, x, y) => {
  bx(x, y, 24, 20, "#6b452c");
  for (let k = 0; k < 2; k++) {
    r(x + 2, y + 2 + k * 9, 20, 7, "#2c1c12");
    for (let q = 0; q < 9; q++) {
      const h = 6 - ((q * 7 + k) % 3);
      r(x + 3 + q * 2, y + 3 + k * 9 + ((q * 7 + k) % 3), 2, h, BOOK[(q * 3 + k) % 5]);
    }
  }
};
const ROOM_BOARD = { review: "#33464a", reception: "#4a372e", break: "#363c54" };

export function drawSharedRoom(zone, width, r, frame) {
  const bx = (x, y, w, h, color, top) => {
    r(x - 1, y - 1, w + 2, h + 2, frame);
    r(x, y, w, h, color);
    if (top) r(x, y, w, 1, top);
  };
  r(0, 0, width, 86, frame);
  officeBoard(r, 2, 0, width - 4, 84, ROOM_BOARD[zone]);
  if (zone === "review") {
    shelf(r, bx, width - 32, 3);
    bx(14, 47, width - 32, 15, "#8d6040", "#b38258");
    r(14, 59, width - 32, 3, "#5d3c24");
    for (let x = 24; x < width - 34; x += 24) {
      bx(x, 50, 8, 8, "#ecebdf");
      r(x + 1, 52, 6, 1, "#7c8a8a");
      r(x + 1, 54, 5, 1, "#7c8a8a");
      r(x + 1, 56, 6, 1, "#c9744f");
    }
    officePlanter(r, bx, 8, 77);
  } else if (zone === "reception") {
    r(16, 54, width - 32, 24, "#6e3340");
    r(18, 56, width - 36, 20, "#7f3e4d");
    bx(14, 30, width - 28, 13, "#7a4632", "#ffb08a");
    r(14, 39, width - 28, 4, "#53301f");
    bx(width / 2 - 6, 19, 12, 9, "#c8d0cf");
    r(width / 2 - 5, 20, 10, 6, "#17353a");
    officePlanter(r, bx, width - 14, 23);
  } else {
    r(14, 50, 86, 28, "#2d4a5c");
    r(16, 52, 82, 24, "#375a6e");
    bx(20, 32, 74, 10, "#5f7f95", "#7c9db2");
    bx(20, 42, 74, 8, "#4f6d82");
    for (const x of [44, 69]) r(x, 33, 1, 16, "#3c5567");
    bx(15, 36, 6, 16, "#486478");
    bx(93, 36, 6, 16, "#486478");
    bx(40, 62, 34, 8, "#8d6040", "#b38258");
    r(54, 63, 4, 4, "#eef2ee");
    bx(width - 22, 6, 13, 26, "#cdd6d6");
    r(width - 20, 9, 9, 9, "#5fa7c9");
    r(width - 19, 21, 3, 2, "#b5483f");
    bx(width - 42, 16, 14, 16, "#6b452c");
    bx(width - 39, 9, 8, 7, "#3a3f45");
    r(width - 37, 13, 4, 2, "#ffb08a");
  }
}
