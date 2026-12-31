// Render the office with sprites from draw-office.mjs and placement from office-plan.js.
import { t } from "../core/language.js";
import { div, image } from "gpui-kit";
import { h_flex, v_flex, Button, InputState, Input, ScrollHandle } from "gpui-base";
import { checking, hc, notify, panes, run, settings, shared, window } from "herdr";
import {
  emptyDesk, stateCounts, MIN_ROOM_COUNT, CAPACITY, characterLook, position, deskPosition, ROOM_WIDTH, roomZone, officeAgents, officeBubble, drawSharedRoom, sharedRoomWidth,
  scale, SHARED_SLOT_GAP, SCENE_HEIGHT, lastReader, draftKey, isDraftCleared, overflowing, assignSeats, walkPath,
} from "../core/office-plan.js";
import { programTool } from "../core/summary.js";
import { BoardAccess } from "../shared/board.js";
import {
  goToScreen, activeScreen, listState, projects, selectProject, selectedProject, openNewProject,
} from "../shared/project.js";
import { agentLabel, toolSquare, link, heading, button, statePoint, skeleton, message, glassEnabled, glassArea, glassCard, glassRow, pill, radius } from "../shared/components.js";
import { TOOL_TITLE, STATE_TITLE, METRICS, color } from "../shared/theme.js";
import { replyQuestion, allLocalAgents } from "../shared/reply.js";

const SPEED = 70; // World units per second.
const READ_INTERVAL = 2000;
const ROW_COUNT = 14;
const PANEL_WIDTH = 344;
const PANEL_HEIGHT = 320; // Height of the panel beneath a narrow scene.
const SEARCH = 12;
const SCENE_EDGE = 16;
const TOP_HEIGHT = 40; // Height of the count bar and its bottom gap.
const POLL_INTERVAL = 250;
const FILTERS = [["blocked", "waiting"], ["working", "working"], ["done", "done"], ["idle", "idle"]];
const ZONES = [["review", "Review room"], ["reception", "Waiting for you"], ["break", "Break"]];

const officeSprite = (spriteScale, name, x, y, width, height) => image(`mods/agent-paddock/screens/office/${spriteScale}/${name}.png`)
  .absolute().left(x).top(y).w(width).h(height);
const programLabel = (a) => TOOL_TITLE[programTool(a.program)] ?? a.program?.name ?? t("Agent");
const visible = () => window()?.visible === true && activeScreen() === "office";

function goToTerminal(agent) {
  try {
    goToScreen("terminal");
    // Open the parent terminal for a child agent without a pane.
    run("agent.focus", { terminal: agent.open });
    if (panes().some((p) => p.terminal === agent.open)) run("pane.focus", { terminal: agent.open });
  } catch (error) {
    notify({ title: t("Couldn't open the terminal"), body: String(error?.message ?? error), level: "error" });
  }
}

export default class Office {
  init(cx) {
    this.handle = cx.focus_handle();
    this.scroll = ScrollHandle.new();
    this.scrollTerminal = ScrollHandle.new();
    this.selected = null;
    this.filter = null;
    this.size = { width: 0, height: 0 };
    this.sceneArea = { width: 0, height: 0 };
    this.spriteScale = 2;
    this.slots = new Map();
    this.positions = new Map();
    this.generation = 0;
    this.signature = "";
    this.lastData = null;
    this.model = null; // The latest data snapshot used by render.
    this.modelSignature = "";
    this.loopCount = false;
    this.onScreen = null; // { address, rows, error }
    this.readTime = -Infinity;
    this.read = lastReader(async (address) => {
      try {
        const r = await hc(["read", address, "--lines", String(ROW_COUNT)]);
        return r.code === 0
          ? { address, rows: r.stdout.trimEnd().split(/\r?\n/).slice(-ROW_COUNT), error: null }
          : { address, rows: [], error: r.stderr.trim() || `hc ${r.code}` };
      } catch (e) {
        return { address, rows: [], error: String(e?.message ?? e) };
      }
    }, (address) => visible() && this.selected === address);
    this.busy = new Set();
    this.replyError = new Map();
    this.draft = null; // Identity of the question that owns the input.
    this.reply = InputState.new({ placeholder: t("Write another reply") });
    this.reply.on("submit", (_e, cx) => this.sendDraft(cx));
    this.access = new BoardAccess(() => {
      const selected = selectedProject();
      if (selected) return [selected.path];
      return listState() === "loading" ? null : projects().map((p) => p.path);
    }, visible);
    this.launch(cx);
  }

  focusElement() { this.handle.focus(); }

  close() { this.access.close(); }

  // Run the data loop only while the screen and window are visible.
  launch(cx) {
    if (this.loopCount || checking() || !visible()) return;
    this.loopCount = true;
    cx.spawn(async (cx) => {
      try {
        // This may run from render, where cx.notify is unavailable.
        await cx.sleep(0);
        while (visible()) {
          this.access.sync(cx);
          this.update(cx);
          this.readTerminal(cx);
          await cx.sleep(POLL_INTERVAL);
        }
      } finally {
        this.loopCount = false;
        this.access.close();
        // Cancel movement and show agents seated on return.
        this.positions.clear();
        this.generation++;
        this.modelSignature = "";
        this.readTime = -Infinity;
      }
    });
  }

  dataModel() {
    const state = listState();
    if (state === "loading" || state === "unavailable") return { state };
    const selected = selectedProject();
    const list = (selected ? [selected] : projects()).map(({ path, name, spaceList }) => ({ path, name, spaceList }));
    if (!list.length) return { state: "empty" };
    // Keep the last scene visible while refreshing on return.
    let data = this.access.read();
    const selection = list.map((p) => p.path).join("\n");
    if (data.state !== "loading") this.lastData = { selection, data };
    else if (this.lastData?.selection === selection) data = this.lastData.data;
    else return { state: "loading" };
    const names = new Map(list.map((p) => [p.path, p.name]));
    const people = officeAgents(allLocalAgents(), data.tasks, list)
      .map((k) => ({ ...k, question: k.question && { path: k.question.path, task: k.question.task }, task: k.task && { task: k.task.task }, projectTitle: names.get(k.path) }));
    return { state: "full", list, selection, selected: Boolean(selected), errors: data.errors, people };
  }

  // Start walks when data changes. Rendering only draws them.
  update(cx) {
    const model = this.dataModel();
    model.animated = shared("agent-paddock.settings")?.officeMotion !== false;
    if (model.state === "full") {
      this.slots = assignSeats(model.people, this.slots);
      model.slots = this.slots;
      if (model.selection !== this.signature || model.animated !== this.model?.animated) {
        this.signature = model.selection;
        this.generation++;
        this.positions.clear();
      }
      const rooms = model.list.map((p) => p.path);
      for (const address of this.positions.keys()) {
        const slot = this.slots.get(address);
        if (!slot || slot.slot >= CAPACITY) this.positions.delete(address);
      }
      for (const { agent } of model.people) {
        const slot = this.slots.get(agent.address);
        if (slot.slot >= CAPACITY) continue;
        const target = position(slot, rooms);
        if (model.animated) this.motion(cx, agent.address, target);
        else this.positions.set(agent.address, { ...target, target, duration: 0, walking: false, order: 0 });
      }
    } else this.positions.clear();
    const signature = JSON.stringify({ ...model, slots: model.slots && [...model.slots] });
    if (signature === this.modelSignature) return;
    this.modelSignature = signature;
    this.model = model;
    if (model.state === "full" && this.selected && !this.selectedPerson()) this.selected = null;
    this.syncDraft();
    cx.notify();
  }

  selectedPerson() {
    return this.model?.people?.find((k) => k.agent.address === this.selected) ?? null;
  }

  // Discard drafts when the selected question, task or agent changes.
  syncDraft() {
    const person = this.selectedPerson();
    const key = draftKey(person?.question, this.selected);
    if (key === this.draft) return;
    this.draft = key;
    this.reply.set_value("");
  }

  readTerminal(cx) {
    const address = this.selected;
    if (!address || Date.now() - this.readTime < READ_INTERVAL) return;
    this.readTime = Date.now();
    cx.spawn((cx) => this.read(address, (result) => {
      if (!visible() || this.selected !== result.address || JSON.stringify(result) === JSON.stringify(this.onScreen)) return;
      this.onScreen = result;
      this.scrollTerminal.scroll_to_item(1);
      cx.notify();
    }));
  }

  select(cx, address) {
    if (this.selected !== address) {
      this.selected = address;
      this.onScreen = null;
      this.readTime = -Infinity;
      this.syncDraft();
      if (address) this.readTerminal(cx);
      else this.read(null);
    }
    cx.notify();
  }

  visit(cx, direction) {
    // Reach agents outside the visible seats through the overflow button.
    const seen = (this.model?.people ?? [])
      .filter((k) => this.slots.get(k.agent.address)?.slot < CAPACITY && (!this.filter || k.state === this.filter))
      .map((k) => k.agent.address);
    if (!seen.length) return;
    const i = seen.indexOf(this.selected);
    this.handle.focus();
    this.select(cx, seen[i < 0 ? 0 : (i + direction + seen.length) % seen.length]);
    // The second scroll child is an invisible anchor for the selection.
    this.scroll.scroll_to_item(1);
  }

  sendDraft(cx) {
    const draft = this.draft;
    const text = this.reply.value().trim();
    // A changed question or target invalidates the draft before sending.
    this.update(cx);
    const person = this.selectedPerson();
    if (person?.question && text && draft === this.draft) this.sendReply(cx, person, text);
  }

  sendReply(cx, person, text) {
    const { question: record, agent } = person;
    const id = `${record.path}#${record.task.number}`;
    if (this.busy.has(id)) return;
    this.busy.add(id);
    this.replyError.delete(id);
    const sent = { key: draftKey(record, agent.address), text: this.reply.value() };
    cx.spawn(async (cx) => {
      try {
        await replyQuestion(cx, this.access, record.path, record.task, text, agent.address);
        if (isDraftCleared({ key: this.draft, text: this.reply.value() }, sent)) this.reply.set_value("");
      } catch (e) {
        this.replyError.set(id, String(e?.message ?? e));
      }
      this.busy.delete(id);
      cx.notify();
    });
    cx.notify();
  }

  // Animate moves along the hallway. Wake only after each transition ends. Place agents immediately on first display, return or room rearrangement.
  motion(cx, address, target) {
    let k = this.positions.get(address);
    if (!k) {
      this.positions.set(address, k = { x: target.x, y: target.y, target, duration: 0, walking: false, order: 0 });
      return k;
    }
    if (k.target.x === target.x && k.target.y === target.y) return k;
    const steps = walkPath(k, target);
    const order = ++k.order;
    k.target = target;
    const step = (a) => {
      const duration = Math.round(Math.min(1500, Math.max(150, (Math.abs(a.x - k.x) + Math.abs(a.y - k.y)) / SPEED * 1000)));
      Object.assign(k, { x: a.x, y: a.y, duration, walking: true });
    };
    if (!steps.length) {
      Object.assign(k, { x: target.x, y: target.y, walking: false });
      return k;
    }
    step(steps[0]);
    cx.spawn(async (cx) => {
      for (let i = 1; i <= steps.length; i++) {
        await cx.sleep(k.duration);
        // Stop if the agent leaves, the scene changes or a new walk supersedes this one.
        if (this.positions.get(address) !== k || k.order !== order) return;
        if (i < steps.length) step(steps[i]);
        else k.walking = false;
        cx.notify();
      }
    });
    return k;
  }

  countBar(people) {
    const colors = color();
    const counts = stateCounts(people);
    const shown = FILTERS.filter(([d]) => counts[d] || this.filter === d);
    return h_flex().flex_none().flex_wrap().items_center().gap(12)
      .when(!shown.length, (el) => el.child(div().text_color(colors.muted)
        .child(t("No open agents. Click an empty desk to add a task."))))
      .children(shown.map(([state, name]) => {
        const pressed = this.filter === state;
        const counter = Button.new(`office-filter-${state}`).flex().items_center().gap(8).h(28).px(12).rounded(pill(28))
          .border_1().border_color("#00000000").bg(colors.surface).cursor_pointer().text_size(13)
          .text_color(colors[state] ?? colors.muted).font_semibold()
          .when(pressed, (el) => el.bg(colors.selected))
          .hover((s) => s.bg(colors.hover)).focus((s) => s.border_color(colors.foreground))
          .selected(pressed)
          .accessibility_label(t(pressed ? { one: "{n} agent {state}, clear filter", other: "{n} agents {state}, clear filter" } : { one: "{n} agent {state}, show only these", other: "{n} agents {state}, show only these" }, { n: counts[state], state: t(name) }))
          .on_click((_e, cx) => {
            this.filter = pressed ? null : state;
            cx.notify();
          })
          .child(statePoint(state))
          .child(`${counts[state]} ${t(name)}`);
        return glassRow(counter, pressed, pill(28));
      }));
  }

  characterLayer(address, layer, state, k, dx = 0, dy = 0) {
    const spriteScale = this.spriteScale;
    const transition = { duration: Math.max(1, k.duration), easing: "linear" };
    return div().id(`office-${layer}-${address}-${this.generation}-${spriteScale}`).absolute()
      .left((k.x - 7) * spriteScale - 1 + dx).top((k.y - 27) * spriteScale - 1 + dy)
      .when(this.model.animated, (el) => el.transition("left", transition).transition("top", transition))
      .when(Boolean(this.filter) && this.filter !== state, (el) => el.opacity(0.3));
  }

  character(person, personName, reviewMark) {
    const colors = color();
    const { agent, zone, state, manager } = person;
    const address = agent.address;
    const LAYER = this.spriteScale;
    const k = this.positions.get(address);
    if (!k) return null;
    const tool = programTool(agent.program) ?? "other";
    const { hair, skin, fringe } = characterLook(personName);
    const isRunning = !k.walking && state === "working" && zone.startsWith("room:");
    const pose = k.walking ? "walk-0" : zone.startsWith("room:") ? "desk" : zone === "reception" ? "standing" : "front";
    const background = Number(pose === "desk" || pose === "standing");
    const square = (poseName) => {
      const upward = poseName === "walk-1" ? LAYER : 0;
      return div().absolute().left(0).top(0).w(14 * LAYER).h(28 * LAYER)
        .child(officeSprite(LAYER, `person-${tool}-${skin}-${poseName}`, 0, 0, 14 * LAYER, 28 * LAYER))
        .child(officeSprite(LAYER, `hair-${hair}-${background}-${fringe}`, 2 * LAYER, 3 * LAYER - upward, 10 * LAYER, 10 * LAYER))
        .when(manager, (el) => el.child(officeSprite(LAYER, "crown", 0, -upward, 14 * LAYER, 28 * LAYER)));
    };
    const animate = (id, el, period) => el.id(id).loop("opacity", { from: 0, to: 1, period, easing: "linear" });
    const bubble = officeBubble(person);
    const selected = this.selected === address;
    const name = `${programLabel(agent)} ${personName}${manager ? `, ${t("manager")}` : ""}, ${person.projectTitle}, ${t(STATE_TITLE[state])}`;

    const personButton = Button.new(`office-agent-${address}`).relative().w(14 * LAYER + 2).h(28 * LAYER + 2).rounded(radius("chip"))
      .border_1().border_color(selected ? colors.focusStroke : "#00000000").cursor_pointer()
      .when(selected, (el) => el.bg(colors.selected))
      .hover((s) => s.border_color(colors.muted)).focus((s) => s.border_color(colors.focusStroke))
      .accessibility_label(name).tooltip(name)
      .on_click((_e, cx) => this.select(cx, address))
      .child(square(pose));
    if (k.walking) personButton.child(animate(`office-step-${address}`, square("walk-1"), 280));
    else if (isRunning && this.model.animated) personButton.child(animate(`office-type-${address}`, square("desk-typing"), 640));

    return this.characterLayer(address, "person", state, k)
      .child(personButton)
      .when(Boolean(bubble) && !k.walking, (el) => el.child(officeSprite(LAYER, bubble, 2 * LAYER + 1, -10 * LAYER, 10 * LAYER, 12 * LAYER)))
      .when(reviewMark && !k.walking, (el) => el.child(
        officeSprite(LAYER, "review-mark", 4 * LAYER + 1, 32 * LAYER + 1, 7 * LAYER, LAYER)));
  }

  characterLabel({ person, personName, width }, childOrder) {
    const colors = color();
    const { agent, zone, state } = person;
    const k = this.positions.get(agent.address);
    if (!k || (k.walking && SHARED_SLOT_GAP[zone])) return null;
    const spriteScale = this.spriteScale;
    const selected = this.selected === agent.address;
    const dx = (14 * spriteScale + 2 - width) / 2;
    const dy = 28 * spriteScale + 1 + (childOrder ? 16 : 0);
    return this.characterLayer(agent.address, "name", state, k, dx, dy).flex().w(width).h(16).justify_center()
      .child(div().max_w_full().truncate().rounded(radius("chip")).px(4).text_size(12).line_height("16px")
        .font_medium().bg(selected ? colors.accent : state === "blocked" ? colors.blocked : `${colors.surface}d9`)
        .text_color(selected ? colors.accent_foreground : state === "blocked" ? colors.badge : colors.foreground)
        .child(personName));
  }

  scene(model) {
    const colors = color();
    const { list, people, slots } = model;
    const LAYER = this.spriteScale;
    const N = list.length;
    const rooms = list.map((p) => p.path);
    const left = (i) => i * ROOM_WIDTH * LAYER;
    const width = Math.max(MIN_ROOM_COUNT, N) * ROOM_WIDTH;
    const sharedWidth = sharedRoomWidth(N);
    const scene = div().relative().flex_none().w(width * LAYER).h(SCENE_HEIGHT * LAYER).rounded(radius("chip")).overflow_hidden();

    for (let i = 0; i < width / ROOM_WIDTH; i++) {
      scene.child(officeSprite(LAYER, "scene-floor", left(i), 0, ROOM_WIDTH * LAYER, SCENE_HEIGHT * LAYER));
      scene.child(officeSprite(LAYER, i < N ? `room-${i % 4}` : "room-empty", left(i), 0, ROOM_WIDTH * LAYER, 124 * LAYER));
    }
    ZONES.forEach(([zone], i) => {
      const x = Math.round(i * sharedWidth);
      const w = Math.round((i + 1) * sharedWidth) - x;
      if (w === ROOM_WIDTH) {
        scene.child(officeSprite(LAYER, zone, x * LAYER, 140 * LAYER, w * LAYER, 86 * LAYER));
        return;
      }
      const room = div().absolute().left(x * LAYER).top(140 * LAYER).w(w * LAYER).h(86 * LAYER).overflow_hidden();
      drawSharedRoom(zone, w, (dx, y, width, heightValue, fill) => {
        room.child(div().absolute().left(Math.round(dx) * LAYER).top(y * LAYER).w(width * LAYER).h(heightValue * LAYER).bg(fill));
      }, colors.surface);
      scene.child(room);
    });
    const hallway = div().absolute().left(2 * LAYER).top(124 * LAYER).w((width - 4) * LAYER).h(14 * LAYER).overflow_hidden();
    for (let x = 0; x < width - 4; x += 14) hallway.child(officeSprite(LAYER, "hallway", x * LAYER, 0, 14 * LAYER, 14 * LAYER));
    const rug = div().absolute().left(8 * LAYER).top(128 * LAYER).w((width - 16) * LAYER).h(6 * LAYER).overflow_hidden();
    for (let x = 0; x < width - 16; x += ROOM_WIDTH) rug.child(officeSprite(LAYER, "rug", x * LAYER, 0, ROOM_WIDTH * LAYER, 6 * LAYER));
    scene.child(hallway).child(rug);

    // Dim inactive rooms and light the screens at occupied desks.
    list.forEach((p, i) => {
      if (people.some((k) => k.zone === roomZone(p.path))) return;
      scene.child(officeSprite(LAYER, "room-dim", left(i) + 2 * LAYER, 32 * LAYER, 124 * LAYER, 88 * LAYER));
    });
    for (const k of people) {
      const slot = slots.get(k.agent.address);
      if (k.state !== "working" || !k.zone.startsWith("room:") || slot.slot >= CAPACITY || this.positions.get(k.agent.address)?.walking) continue;
      const { x, y } = position(slot, rooms);
      scene.child(officeSprite(LAYER, "lamp-glow", (x - 7) * LAYER, (y - 43) * LAYER, 40 * LAYER, 40 * LAYER))
        .child(officeSprite(LAYER, "screen-glow", (x - 14) * LAYER, (y - 40) * LAYER, 28 * LAYER, 28 * LAYER))
        .child(div().id(`office-screen-${k.agent.address}-${LAYER}`).absolute().left((x - 6) * LAYER).top((y - 31) * LAYER)
          .w(12 * LAYER).h(7 * LAYER)
          .when(model.animated, (el) => el.loop("opacity", { from: 0.45, to: 1, period: 1600 }))
          .child(officeSprite(LAYER, "screen", 0, 0, 12 * LAYER, 7 * LAYER)));
    }

    const label = () => h_flex().absolute().items_center().h(20).px(4)
      .text_size(13).font_medium().line_height("20px").text_color(colors.foreground);
    const selected = model.selected;
    list.forEach((p, i) => {
      scene.child(Button.new(`office-room-${p.path}`).absolute().left(left(i) + 4 * LAYER - 1).top(3 * LAYER - 1)
        .flex().items_center().h(22).max_w(ROOM_WIDTH * LAYER - 16).px(4).rounded(radius("chip"))
        .border_1().border_color("#00000000").cursor_pointer().text_size(13).font_medium().line_height("20px").text_color(colors.foreground)
        .hover((s) => s.border_color(colors.muted)).focus((s) => s.border_color(colors.focusStroke))
        .accessibility_label(selected ? t("Show all projects") : t("Select project {name}", { name: p.name }))
        .tooltip(selected ? t("Show all projects") : t("Show only this project"))
        .on_click(() => selectProject(selected ? null : p.path))
        .child(div().min_w_0().truncate().child(p.name)));
      const empty = emptyDesk(slots, roomZone(p.path));
      if (empty === null) return;
      const desk = deskPosition(i, empty);
      scene.child(Button.new(`office-desk-${p.path}`).absolute().left(desk.x * LAYER).top((desk.y - 9) * LAYER)
        .flex().items_center().justify_center().w(36 * LAYER).h(32 * LAYER).rounded(radius("chip"))
        .border_1().border_color("#00000000").cursor_pointer().text_size(20).text_color("#00000000")
        .hover((s) => s.text_color(colors.accent).border_color(colors.muted).bg(colors.hover)).focus((s) => s.text_color(colors.accent).border_color(colors.focusStroke))
        .accessibility_label(t("New task for {name}: go to Tasks", { name: p.name }))
        .tooltip(t("Empty desk: go to Tasks"))
        .on_click(() => {
          selectProject(p.path);
          goToScreen("tasks");
        })
        .child("+"));
    });
    ZONES.forEach(([, name], i) => scene.child(label().left((Math.round(i * sharedWidth) + 4) * LAYER).top(141 * LAYER).child(t(name))));

    const overflowBadge = (zone, x, y) => {
      const addresses = overflowing(slots, zone);
      if (!addresses.length) return;
      scene.child(Button.new(`office-overflow-${zone}`).absolute().left(x).top(y)
        .flex().items_center().h(20).px(8).rounded(pill(20, 4)).bg(colors.raised).border_1().border_color(colors.border).cursor_pointer()
        .text_size(12).line_height("16px").text_color(colors.foreground)
        .hover((s) => s.border_color(colors.muted)).focus((s) => s.border_color(colors.focusStroke))
        .accessibility_label(t({ one: "{n} more agent, cycle through", other: "{n} more agents, cycle through" }, { n: addresses.length }))
        // Cycle through overflow agents with each click.
        .on_click((_e, cx) => this.select(cx, addresses[(addresses.indexOf(this.selected) + 1) % addresses.length]))
        .child(`+${addresses.length}`));
    };
    list.forEach((p, i) => overflowBadge(roomZone(p.path), left(i) + ROOM_WIDTH * LAYER - 48, 36 * LAYER - 4));
    ZONES.forEach(([zone], i) => overflowBadge(zone, Math.round((i + 1) * sharedWidth) * LAYER - 48, 140 * LAYER + 4));

    const visibleItems = people.flatMap((person) => {
      const slot = slots.get(person.agent.address);
      if (slot.slot >= CAPACITY) return [];
      const personName = agentLabel(person.agent);
      const kon = position(slot, rooms);
      const nameWidth = [...personName].length * 8 + 8;
      const labelEn = Math.min(nameWidth, (SHARED_SLOT_GAP[slot.zone] ?? 56) * 2 * LAYER - 4,
        2 * Math.min(kon.x, width - kon.x) * LAYER);
      return [{ person, personName, kon, width: labelEn, reviewMark: slot.zone === "review" && kon.y === 184 }];
    });
    // Shift a badge down one row when it overlaps its neighbor.
    const childOrders = new Set();
    for (const g of visibleItems.sort((a, b) => a.kon.x - b.kon.x)) {
      if (visibleItems.some((d) => d.kon.y === g.kon.y && d.kon.x < g.kon.x && !childOrders.has(d)
        && (g.kon.x - d.kon.x) * LAYER < (g.width + d.width) / 2)) childOrders.add(g);
    }
    visibleItems.sort((a, b) => a.kon.y - b.kon.y);
    for (const g of visibleItems) {
      const el = this.character(g.person, g.personName, g.reviewMark);
      if (el) scene.child(el);
    }
    for (const g of visibleItems) {
      const name = this.characterLabel(g, childOrders.has(g));
      if (name) scene.child(name);
    }
    return scene;
  }

  // Anchor keyboard scrolling at the selected agent's destination.
  anchor(model, width, height) {
    const slot = model.slots.get(this.selected);
    if (!slot) return div().absolute().left(0).top(0).w(1).h(1);
    const p = position({ ...slot, slot: Math.min(slot.slot, CAPACITY - 1) }, model.list.map((x) => x.path));
    const x = Math.max(0, (this.sceneArea.width - width) / 2);
    const y = Math.max(0, (this.sceneArea.height - height) / 2);
    return div().absolute().left(x + (p.x - 7) * this.spriteScale).top(y + (p.y - 27) * this.spriteScale)
      .w(14 * this.spriteScale).h(28 * this.spriteScale);
  }

  questionSection(person) {
    const colors = color();
    const record = person.question;
    const { task } = record;
    const id = `${record.path}#${task.number}`;
    const closed = this.busy.has(id);
    return v_flex().flex_none().gap(8).px(16).py(12).bg(colors.blockbg)
      .child(div().mb(4).font_semibold().child(task.question.text))
      .child(h_flex().flex_wrap().gap(8).children(task.question.options.map((s, i) =>
        button(`office-reply-${id}-${i}`, div().min_w_0().child(s), (cx) => this.sendReply(cx, person, s), { primary: i === 0, closed })
          .h_auto().min_h(METRICS.button).py(8).max_w_full().accessibility_label(s))))
      .child(h_flex().items_center().gap(8)
        .child(glassArea(h_flex().flex_1().min_w_0().min_h(36).px(12).py(4).items_center().rounded(radius("space")).border_1().border_color(colors.border).bg(colors.surface))
          .child(Input.new(this.reply).flex_1().min_w_0()))
        .child(button("office-free-reply", t("Send"), (cx) => this.sendDraft(cx), { closed })))
      .when(this.replyError.has(id), (el) => el.child(div().text_size(13).text_color(colors.blocked).child(this.replyError.get(id))));
  }

  panel(person, altta) {
    const colors = color();
    const { agent, task, question, state } = person;
    const readValue = this.onScreen?.address === agent.address ? this.onScreen : null;
    const not = (text) => div().text_size(13).text_color(colors.muted).child(text);
    const box = v_flex().id("office-panel").flex_none().min_h(0).overflow_y_scrollbar();
    const surface = (altta ? box.w_full().h(Math.min(PANEL_HEIGHT, Math.floor(this.size.height / 2))) : box.w(PANEL_WIDTH).h_full())
      .rounded(radius("innerCard")).bg(colors.raised).border_1().border_color(colors.border);
    // Leave room below the panels for the rounded corners.
    return (glassEnabled() ? glassCard(surface.pb(12), { kind: "innerCard" }) : surface)
      .child(v_flex().flex_none().px(16).py(12)
        .child(h_flex().items_center().justify_between().gap(8)
          .child(h_flex().flex_1().min_w_0().items_center().gap(8)
            .child(toolSquare(programTool(agent.program)))
            .child(heading(agentLabel(agent)).min_w_0().truncate()))
          .child(link("office-open-terminal", t("Open terminal"), () => goToTerminal(agent))
            .when(agent.open !== agent.address, (el) => el.tooltip(t("Open parent terminal"))))
          .child(link("office-close", t("Close"), (cx) => this.select(cx, null))))
        .child(not(`${programLabel(agent)}, ${person.projectTitle}${person.manager ? ` · ${t("Manager")}` : ""}`))
        .when(Boolean(task), (el) => el.child(not(`T-${task.task.number} ${task.task.name}`)))
        .child(div().mt(8).child(statePoint(state, { labeled: true }))))
      .child(v_flex().id("office-terminal").flex_1().min_h(96).px(16).py(12).bg(colors.surface)
        .overflow_y_scrollbar().track_scroll(this.scrollTerminal)
        .on_size_change((_size, cx) => {
          this.scrollTerminal.scroll_to_item(1);
          cx.notify();
        })
        .font_family("JetBrains Mono").text_size(13).line_height("22px")
        .accessibility_label(t("Last terminal lines"))
        .child(v_flex().flex_none().min_w_0()
          .when(!readValue, (el) => el.child(not(t("Reading terminal…"))))
          .when(Boolean(readValue?.error), (el) => el
            .child(div().text_color(colors.blocked).child(t("Couldn't read the terminal. {error}", { error: readValue.error }))))
          .when(Boolean(readValue && !readValue.error && !readValue.rows.join("").trim()), (el) => el.child(not(t("No terminal output yet."))))
          .children((readValue?.rows ?? []).map((s) => div().flex_none().child(s || " "))))
        // Scroll to the end even when the final logical row is taller than the viewport.
        .child(div().flex_none().h(1)))
      .when(Boolean(question), (el) => el.child(this.questionSection(person)))
      .when(!question && state === "blocked", (el) => el.child(not(t("No question on the board. Reply in the terminal.")).px(16).py(12)));
  }

  render(cx) {
    const colors = color();
    // Visibility changes trigger a render that can restart the data loop.
    this.launch(cx);
    const root = v_flex().id("office").size_full().min_w_0().min_h(0).p(SCENE_EDGE).gap(12)
      .text_size(14).line_height(1.5).text_color(colors.foreground)
      .on_size_change(({ width: viewportWidth, height: viewportHeight }, cx) => {
        const width = Math.round(viewportWidth / settings().zoom);
        const height = Math.round(viewportHeight / settings().zoom);
        if (width === this.size.width && height === this.size.height) return;
        this.size = { width, height };
        cx.notify();
      });
    const model = this.model;
    if (!model || model.state === "loading") return root.child(skeleton());
    if (model.state === "unavailable") {
      return root.child(message(t("Couldn't open the office"), t("Check that Herdr is running."), { error: true }));
    }
    if (model.state === "empty") {
      return root.child(message(t("The office is empty"), t("Add a project and start a task, and agents take their desks."), {
        action: button("office-new-project", t("Add new project"), () => openNewProject(), { primary: true }),
      }));
    }

    const sceneEn = Math.max(MIN_ROOM_COUNT, model.list.length) * ROOM_WIDTH;
    const person = this.selectedPerson();
    const innerWidth = this.size.width - 2 * SCENE_EDGE;
    // Put the details panel below the scene in a narrow window.
    const panelBeside = Boolean(person) && globalThis.window.viewport_size().width / settings().zoom > 860;
    const altta = Boolean(person) && !panelBeside;
    const scaleWidth = innerWidth - (panelBeside ? PANEL_WIDTH + SEARCH : 0);
    const bottomPanelHeight = altta ? Math.min(PANEL_HEIGHT, Math.floor(this.size.height / 2)) + SEARCH : 0;
    const scaleHeight = this.size.height - 2 * SCENE_EDGE - TOP_HEIGHT - bottomPanelHeight;
    this.spriteScale = scale(sceneEn, scaleWidth, scaleHeight);

    if (model.errors.length) {
      root.child(message(t("A board couldn't be opened"), model.errors.map((h) => h.message).join(" "), { error: true }).flex_none());
    }
    const scenePx = sceneEn * this.spriteScale;
    const heightPx = SCENE_HEIGHT * this.spriteScale;
    const body = altta ? v_flex() : h_flex().items_start();
    return root.child(this.countBar(model.people))
      .child(body.flex_1().min_h(0).min_w_0().gap(SEARCH)
        .child(div().id("office-scroll").relative().flex_1().min_w_0().min_h(0)
          .when(altta, (el) => el.w_full())
          .when(!altta, (el) => el.h_full())
          .overflow_scrollbar().track_scroll(this.scroll).track_focus(this.handle)
          .on_size_change(({ width: measuredWidth, height: measuredHeight }, cx) => {
            const zoom = settings().zoom;
            const width = measuredWidth / zoom;
            const height = measuredHeight / zoom;
            if (width === this.sceneArea.width && height === this.sceneArea.height) return;
            this.sceneArea = { width, height };
            if (this.selected) this.scroll.scroll_to_item(1);
            cx.notify();
          })
          .on_key_down((e, cx) => {
            if (e.key === "left" || e.key === "up") this.visit(cx, -1);
            else if (e.key === "right" || e.key === "down") this.visit(cx, 1);
            else if (e.key === "escape") this.select(cx, null);
            else return;
            cx.stop_propagation();
          })
          .child(h_flex().w_full().h_full().min_w(scenePx).min_h(heightPx).items_center().justify_center()
            .child(this.scene(model)))
          .child(this.anchor(model, scenePx, heightPx)))
        .when(Boolean(person), (el) => el.child(this.panel(person, altta))));
  }
}
