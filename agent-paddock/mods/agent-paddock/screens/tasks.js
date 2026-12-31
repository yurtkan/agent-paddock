// Display the task form, unassigned agents, board and card details.
// The header hosts Undo, the board/split toggle and New task.
import { t } from "../core/language.js";
import { randomUUID } from "crypto";
import { div } from "gpui-kit";
import { h_flex, v_flex, Button, InputState, Input, TextareaState, Textarea } from "gpui-base";
import { appHome, knownAgents, layout, panes, run, checking, settings, terminals, window, shared, setShared, focused } from "herdr";
import { TOOLS, DEFAULT, agentArgv, taskDefaults, modelValid } from "../core/settings.js";
import { resumeRoles, sessionRecord, sessionArgv, resumeArgv } from "../core/resume.js";
import { taskText } from "../core/task-prompt.js";
import { settingsFile, readSettings, needsApproval, approveInstructions } from "../shared/settings.js";
import { History, inOrder } from "../core/history.js";
import { shellPath } from "../core/shell.js";
import { programTool } from "../core/summary.js";
import { agentTerminal } from "../core/child-terminals.js";
import { linkError, shouldClear, formProject, requestJob, Drafts } from "../core/interaction.js";
import { questionIdentity } from "../core/speed.js";
import { splitAgent, awaitingApproval, terminalDecision } from "../core/task-state.js";
import { BoardAccess, readBoard } from "../shared/board.js";
import { pendingItems } from "../shared/notifications.js";
import {
  pathKey, layoutScreen, goToScreen, activeScreen, listState, platform, projectLabel, projects, selectedProject, openNewProject, localSpaces, isInStack } from "../shared/project.js";
import { findAgent, linkedAgentState, PERMISSION_WAIT, projectAgent, projectAgentTerminals, replyQuestion, allLocalAgents } from "../shared/reply.js";
import { agentLabel, agentChip, toolLabel, toolSquare, link, heading, button, icon, skeleton, message, instructionsBox, Picker, glassEnabled, glassArea, glassCard, glassRow, pill, radius, pagePadding } from "../shared/components.js";
import { TOOL_TITLE, METRICS, color } from "../shared/theme.js";

const COLUMNS = [["plan", "Plan"], ["in-progress", "In progress"], ["review", "Review"], ["waiting", "stage|Waiting for you"], ["done", "Done"]];
const START_TIMEOUT = 60_000;
const TERMINAL = "task-terminal";
const TERMINAL_BODY = `${TERMINAL}-body`;
const BOARD = "task-board";
/** Publish the verified split terminal address for its title. */
export const SPLIT = "agent-paddock.split";
// Current position in the handoff steps.
const STEP = { plan: 0, "in-progress": 1, review: 2, done: 4 };
const NEXT = { plan: ["in-progress", "Give to writer"], "in-progress": ["review", "Send to review"], review: ["waiting", "Send to me"] };

const keyTask = (path, number) => `${path}#${number}`;
// Create a new focus handle when a card changes columns.
const keyFocus = (path, number, stage) => `${keyTask(path, number)}@${stage}`;
const lock = (board, task) => (task.stage === "done" ? undefined
  : task.dependsOn.find((number) => board.tasks.find((g) => g.number === number)?.stage !== "done"));
const terminalText = (a) => (a && a.open !== a.address ? t("Open parent terminal") : t("Open terminal"));
const seenLink = ({ writerAgent, reviewerAgent, stage }) => ({ writerAgent, reviewerAgent, stage });
const selectionLabel = (a) => `${TOOL_TITLE[programTool(a.program)] ?? t("Agent")} · ${agentLabel(a)} (${a.address})`;

// Open the parent terminal for a child agent without a pane.
export function goToTerminal(agent) {
  goToScreen("terminal");
  run("agent.focus", { terminal: agent.open });
  if (panes().some((p) => p.terminal === agent.open)) run("pane.focus", { terminal: agent.open });
}
const node = (n, id) => (n?.id === id ? n : (n?.children ?? []).map((c) => node(c, id)).find(Boolean));
export const isTerminalOpen = () => {
  const d = node(layout(), TERMINAL);
  return Boolean(d && !d.hidden);
};

const visible = () => window()?.visible === true && activeScreen() === "tasks";

// Highlight the selected option.
function option(id, text, selected, click, { closed = false, tool = null } = {}) {
  const colors = color();
  const item = Button.new(id).flex().flex_none().items_center().gap(8).min_h(28).px(8).rounded(radius("chip"))
    .border_1().border_color(selected ? colors.accent : colors.border).text_size(13).text_color(colors.foreground)
    .when(selected, (el) => el.bg(colors.selected))
    .when(!closed, (el) => el.cursor_pointer().hover((s) => s.bg(colors.hover)).focus((s) => s.border_color(colors.foreground))
      .on_click((_e, cx) => click(cx)))
    .when(closed, (el) => el.disabled(true).opacity(0.45))
    .when(Boolean(tool), (el) => el.child(toolSquare(tool)))
    .child(div().max_w(280).truncate().child(text));
  return glassRow(item, selected, radius("chip"));
}

const label = (text) => div().text_size(13).text_color(color().muted).child(text);
const order = () => h_flex().flex_wrap().gap(8);

export default class Tasks {
  init(cx) {
    this.selection = null;
    this.form = null;
    this.pastEntries = new History();
    this.lastData = null;
    this.error = null;
    this.info = null;
    this.cardError = new Map();
    this.busy = new Set();
    this.focusHandle = new Map();
    // Keep the old focus handle until keyboard focus transfers.
    this.held = new Set();
    this.moving = null;
    this.starting = new Map();
    this.width = 0;
    this.selectionBox = new Picker(cx);
    this.detailsOpen = false;
    this.drafts = new Drafts();
    this.name = InputState.new({ placeholder: t("Task name") });
    this.name.on("submit", (_e, cx) => this.saveForm(cx));
    this.writerModel = InputState.new({ placeholder: t("Model (optional)") });
    this.reviewerModel = InputState.new({ placeholder: t("Model (optional)") });
    this.criteria = TextareaState.new({ placeholder: t("One acceptance criterion per line"), rows: 4 });
    this.access = new BoardAccess(() => {
      const selected = selectedProject();
      if (selected) return [selected.path];
      return listState() === "loading" ? null : projects().map((p) => p.path);
    }, visible);
    if (checking()) return;
    cx.timer.after(0, (cx) => this.probe(cx));
    cx.timer.every(250, (cx) => this.probe(cx));
  }

  // Watch boards only while visible. Refresh on return.
  probe(cx) {
    if (this.moving && layoutScreen() !== "tasks") {
      this.moving = null;
      cx.notify();
    }
    if (!visible()) {
      this.terminalTarget = undefined;
      return this.access.close();
    }
    this.access.sync(cx);
    this.takeRequest(cx);
    this.checkFormProject(cx);
    this.setupDraft(cx);
    this.drafts.drop(this.access.read(), this.access.paths());
    this.publish();
    this.maintenance(cx);
    this.syncTerminal();
    this.syncHeight();
  }

  // Close a draft if its project closes.
  checkFormProject(cx) {
    const form = this.form;
    if (!form || listState() !== "ready" || this.busy.has("form")) return;
    if (projects().some((p) => p.path === form.path)) return;
    this.form = null;
    this.error = t("The new task form closed because its project was closed.");
    cx.notify();
  }

  // Prefer the selected card, then a waiting agent, then a working agent for the split terminal.
  // Show the terminal block only when global focus matches the target.
  syncTerminal() {
    if (!isTerminalOpen()) {
      this.terminalTarget = undefined;
      return;
    }
    const selected = selectedProject()?.path;
    if (this.selection && selected && this.selection.path !== selected) this.selection = null;
    const { tasks } = this.access.read();
    const card = this.find(this.selection);
    const requested = this.requested;
    const agent = (requested && card && requested.path === card.path && requested.number === card.task.number
      && projectAgent(card.path, requested.address)) || splitAgent({
      card,
      pendingItems: pendingItems(tasks, projects(), selectedProject()),
      tasks: selected ? tasks.filter((k) => k.path === selected) : tasks,
      agent: projectAgent,
    });
    const target = agent?.address ?? null;
    const isFocused = focused()?.agent ?? null;
    const { focusItem, show } = terminalDecision(target, isFocused, this.terminalTarget, this.seenFocus);
    this.terminalTarget = target;
    this.seenFocus = isFocused;
    if (focusItem) run("agent.focus", { terminal: target });
    if ((shared(SPLIT) ?? null) !== show) setShared(SPLIT, show);
    const childProcess = show ? `${TERMINAL}-agent` : `${TERMINAL}-empty`;
    if (isInStack(TERMINAL_BODY) !== childProcess) run("layout.select", { stack: TERMINAL_BODY, child: childProcess });
  }

  // Size the board to its content so the terminal starts immediately below it.
  // Compare against the layout height. Measuring independent content avoids resize loops.
  syncHeight() {
    const d = node(layout(), BOARD);
    if (!d) return;
    const currentValue = d.size?.px ?? null;
    let target = null;
    if (isTerminalOpen() && this.contentHeight) {
      const height = globalThis.window.viewport_size().height / (settings().zoom ?? 1);
      // Reserve the header, bottom margin, 12 px gap and 271 px terminal.
      target = Math.round(Math.max(120, Math.min(this.contentHeight + 2 * pagePadding(), height - (METRICS.top + 2 * METRICS.edge + 271))));
    }
    if (target === null ? currentValue === null : currentValue !== null && Math.abs(target - currentValue) <= 1) return;
    try {
      if (target === null) run("layout.resize", { id: BOARD, weight: 1 });
      else {
        run("layout.resize", { id: TERMINAL, weight: 1 });
        run("layout.resize", { id: BOARD, px: target });
      }
    } catch {
      // The terminal stays below the window when sizing is unavailable.
    }
  }

  selectFormProject(cx, form, path) {
    form.path = path;
    form.dependsOn = [];
    form.error = null;
    this.formSettings(cx, form);
  }

  // Read requests from the header.
  takeRequest(cx) {
    const request = shared("agent-paddock.taskRequest");
    // Keep requests in shared state until processed.
    if (!request || listState() === "loading") return;
    setShared("agent-paddock.taskRequest", null);
    const job = requestJob(request, Boolean(this.form));
    if (job === "next") this.openForm(cx, request.path);
    else if (job === "focusItem") {
      // Preserve the open form and report a request whose project closed.
      if (request.path && !projects().some((p) => p.path === request.path)) {
        this.error = t("The requested project is no longer open.");
        cx.notify();
      }
      this.name.focus();
    }
    else this.undoLast(cx);
  }

  // Create a fresh reply input when the selected question changes.
  setupDraft(cx) {
    const k = this.find(this.selection);
    if (!k) return;
    const wasInstalled = this.drafts.install(k.path, k.task, (key) => {
      const input = InputState.new({ placeholder: t("Write another reply") });
      input.on("submit", (_e, cx) => this.freeReply(cx, key));
      return input;
    });
    if (wasInstalled) cx.notify();
  }

  // Publish undo availability and the latest message outside render.
  publish() {
    const undo = this.pastEntries.steps.length > 0;
    if (Boolean(shared("agent-paddock.canUndo")) !== undo) setShared("agent-paddock.canUndo", undo);
    const text = this.error ?? this.info;
    const announce = text ? { text, error: Boolean(this.error) } : null;
    if (JSON.stringify(shared("agent-paddock.announce") ?? null) !== JSON.stringify(announce)) setShared("agent-paddock.announce", announce);
  }

  // Manage focus handles and startup locks outside render.
  maintenance(cx) {
    const data = this.access.read();
    if (data.state === "loading") return;
    let hasChanged = false;
    const request = shared("agent-paddock.goToTask");
    if (request && selectedProject()?.path === request.path) {
      setShared("agent-paddock.goToTask", null);
      this.form = null;
      this.select(this.find(request), cx);
    }
    // Keep the startup lock until the new agent appears or the deadline expires.
    for (const [a, { path, number, role, previous, time }] of this.starting) {
      const address = this.find({ path, number })?.task[`${role}Agent`];
      if ((address !== previous && projectAgent(path, address)) || Date.now() - time >= START_TIMEOUT) {
        this.starting.delete(a);
        hasChanged = true;
      }
    }
    const keys = new Set(data.tasks.map((k) => keyFocus(k.path, k.task.number, k.task.stage)));
    for (const [a, focusHandle] of this.focusHandle) {
      if (keys.has(a)) continue;
      if (!this.held.has(focusHandle)) focusHandle.release();
      this.focusHandle.delete(a);
    }
    for (const a of keys) {
      if (this.focusHandle.has(a)) continue;
      this.focusHandle.set(a, cx.focus_handle());
      hasChanged = true;
    }
    if (hasChanged) cx.notify();
  }

  close() {
    this.access.close();
    for (const focusHandle of new Set([...this.focusHandle.values(), ...this.held])) focusHandle.release();
    this.focusHandle.clear();
    this.held.clear();
  }

  find(selection) {
    const board = selection && this.access.board(selection.path);
    const task = board?.tasks.find((g) => g.number === selection.number);
    return task ? { path: selection.path, board, task } : null;
  }

  // Run each background job once and display errors in the header and card.
  operation(cx, key, work) {
    if (this.busy.has(key)) return;
    this.busy.add(key);
    this.error = null;
    this.info = null;
    this.cardError.delete(key);
    cx.spawn(async (cx) => {
      try {
        await work(cx);
      } catch (e) {
        const text = String(e?.message ?? e);
        this.error = text;
        this.cardError.set(key, text);
      }
      this.busy.delete(key);
      cx.notify();
    });
    cx.notify();
  }

  write(cx, path, name, ...args) {
    return inOrder(path, async () => this.pastEntries.add(await this.access.change(cx, path, { name, args })));
  }

  // Pass the selected task number as the first operation argument.
  change(cx, k, name, ...args) {
    this.operation(cx, keyTask(k.path, k.task.number), (cx) => this.write(cx, k.path, name, k.task.number, ...args));
  }

  undoLast(cx) {
    const path = this.pastEntries.lastPath();
    if (!path) return;
    this.operation(cx, "undo", async (cx) => {
      const taken = await inOrder(path, () => this.pastEntries.undoLast(path, (step) => this.access.undoLast(cx, step)));
      if (taken) this.info = t("Last action undone.");
    });
  }

  move(cx, k, stage) {
    if (k.task.stage === stage) return;
    this.change(cx, k, "move", stage);
  }

  select(k, cx) {
    this.selection = k ? { path: k.path, number: k.task.number } : null;
    this.removalApproval = false;
    this.handoff = false;
    this.error = null;
    this.info = null;
    this.approval = null;
    this.selectionBox?.close();
    this.setupDraft(cx);
    this.syncTerminal();
    cx.notify();
  }

  sendReply(cx, k, text, expected) {
    const { path, task } = k;
    this.operation(cx, keyTask(path, task.number), async (cx) => {
      // A sent reply cannot be undone.
      const { address } = await replyQuestion(cx, this.access, path, task, text.trim(), expected);
      const input = this.drafts.take(path, task);
        if (shouldClear(input?.value(), text)) input.set_value("");
      this.info = t("Reply sent to agent {address}.", { address });
    });
  }

  freeReply(cx, key) {
    const card = this.renderedReplyCard;
    if (card?.key !== key) return;
    const text = this.drafts.take(card.k.path, card.k.task)?.value();
    if (text?.trim()) this.sendReply(cx, card.k, text, card.address);
  }

  launchAgent(cx, k, role = "writer", resume = false) {
    const { path, task } = k;
    const a = keyTask(path, task.number);
    if (this.starting.has(a) || this.busy.has(a)) return;
    this.approval = null;
    this.operation(cx, a, async (cx) => {
      const readCurrent = async () => {
        const board = await readBoard(path);
        const current = board?.tasks.find((g) => g.number === task.number);
        if (!current || current.stage === "done") throw new Error(t("T-{number} can no longer be started.", { number: task.number }));
        if (lock(board, current)) throw new Error(t("Finish the task dependencies first."));
        const address = current[`${role}Agent`];
        const state = linkedAgentState(path, address);
        if (state === "another") throw new Error(t("The agent is open in another project ({address}).", { address }));
        if (state === "project") throw new Error(t("An open agent is already linked to the card ({address}).", { address }));
        if (!current[role] || (resume && address !== task[`${role}Agent`])) throw new Error(t("The task assignment changed. Try again."));
        return { board, task: current };
      };
      await readCurrent();
      const { settingsData } = await readSettings(path);
      if (needsApproval(path, settingsData.instructions)) {
        this.approval = { a, path, instructions: settingsData.instructions, role, resume };
        return;
      }
      const programs = await knownAgents();
      const find = () => {
        const matching = localSpaces().filter((s) => s.folder && pathKey(s.folder) === pathKey(path));
        return matching.find((s) => s.active) ?? matching[0];
      };
      await readCurrent();
      if (!find()) {
        run("space.new", { folder: path, machine: "", focus: false });
        for (let i = 0; i < 50 && !find(); i++) await cx.sleep(200);
      }
      if (!find()) throw new Error(t("Couldn't open a space for the project. Check the folder and try again."));
      const { board, task: current } = await readCurrent();
      const { tool, model } = current[role];
      const program = programs.find((p) => programTool(p) === tool || p.run?.[0] === tool);
      if (!program?.installed) throw new Error(t("{tool} is not installed.", { tool: TOOL_TITLE[tool] }));
      if (sessionArgv(program.run, tool)) throw new Error(t("The agent's Herdr launch command picks a session. Remove it in the program settings."));
      const base = agentArgv(program.run, tool, model);
      const identity = resume ? sessionRecord(current, role) : null;
      const newSession = tool === "claude" && !identity ? randomUUID() : null;
      const argv = resumeArgv(base, tool, identity) ?? (newSession ? [...base, "--session-id", newSession] : base);
      const quote = (y) => shellPath(y, platform());
      const command = `node ${quote(`${appHome()}/mods/agent-paddock/tools/board.mjs`)} --project ${quote(path)}`;
      const task = taskText({ language: settingsData.language, command, path, task: current, role, resume, board,
        resumed: identity, toSave: identity ?? newSession, instructions: settingsData.instructions });
      run("tab.new", { space: find().id, argv, task, focus: false });
      this.starting.set(a, { path, number: task.number, role, previous: current[`${role}Agent`], time: Date.now() });
      this.info = identity ? t("Opening {tool} session.", { tool: TOOL_TITLE[tool] }) : t("{tool} started. It links to the card when it picks up the task.", { tool: TOOL_TITLE[tool] });
    });
  }

  resumeButtons(k) {
    const { path, task, board } = k;
    const a = keyTask(path, task.number);
    const roller = resumeRoles(task, (address) => this.directory.live.has(address));
    const another = task.stage !== "done" && [task.writerAgent, task.reviewerAgent]
      .some((address) => this.directory.live.has(address) && !this.cardAgent(path, address));
    return [
      ...(another ? [label(t("Agent is open in another project"))] : []),
      ...roller.map((role) => button(`resume-${a}-${role}`,
        this.starting.has(a) ? t("Starting…") : role === "writer" ? t("Resume") : t("Resume review"),
        (cx) => { this.select(k, cx); this.launchAgent(cx, k, role, true); },
        { closed: this.busy.has(a) || this.starting.has(a) || Boolean(lock(board, task)) })),
    ];
  }

  // Leave the former agent running and send it no input.
  handoffTool(cx, k, tool) {
    this.handoff = false;
    const { path, task } = k;
    this.operation(cx, keyTask(path, task.number), (cx) => inOrder(path, async () => this.pastEntries.add(await this.access.change(cx, path,
      { name: "handoff", args: [task.number, { tool, model: DEFAULT }, null], seen: seenLink(task) }))));
  }

  linkAgent(cx, k, agent) {
    this.handoff = false;
    const tool = programTool(agent.program);
    const writer = tool && tool !== k.task.writer?.tool ? { tool, model: DEFAULT } : null;
    this.link(cx, k, writer, agent.address, false);
  }

  // Recheck project membership and assignment just before writing, within the write queue.
  // Capture the assignment the user saw.
  link(cx, k, writer, address, drag, seen = seenLink(k.task)) {
    const { path, task } = k;
    this.operation(cx, keyTask(path, task.number), (cx) => inOrder(path, async () => {
      const board = await readBoard(path);
      const current = board?.tasks.find((g) => g.number === task.number);
      const error = linkError(board, task.number, { renderedWriter: seen.writerAgent, drag,
        isAgentInProject: Boolean(projectAgent(path, address)), isWriterLive: Boolean(projectAgent(path, current?.writerAgent)) });
      if (error) throw new Error(error);
      this.pastEntries.add(await this.access.change(cx, path,
        { name: "handoff", args: [task.number, writer, address], seen }));
    }));
  }

  openTerminal(cx, agent) {
    try {
      goToTerminal(agent);
    } catch (e) {
      this.error = t("Couldn't open the terminal. {error}", { error: e?.message ?? e });
    }
    cx.notify();
  }

  // Open the terminal below the board.
  terminalBeside(cx, agent) {
    try {
      run("layout.show", { id: TERMINAL });
      const k = this.find(this.selection);
      this.requested = k && { path: k.path, number: k.task.number, address: agent.address };
      this.terminalTarget = undefined;
      this.syncTerminal();
    } catch (e) {
      this.error = t("Couldn't open the terminal. {error}", { error: e?.message ?? e });
    }
    cx.notify();
  }

  // Drag an unassigned agent onto a card.
  dragAgent(cx, k, address, seen) {
    const agent = projectAgent(k.path, address);
    if (!agent) {
      this.error = t("The agent is not in this task's project.");
      return;
    }
    const tool = programTool(agent.program);
    this.link(cx, k, tool && tool !== k.task.writer?.tool ? { tool, model: DEFAULT } : null, address, true, seen);
  }

  openForm(cx, path = null) {
    const selected = selectedProject();
    const list = projects();
    if (!path && !selected && !list.length) return openNewProject();
    const target = formProject(path, list.map((p) => p.path), selected?.path);
    if (!target) {
      this.error = t("The project is no longer open. The new task form didn't open.");
      return cx.notify();
    }
    this.form = { path: target, dependsOn: [], error: null };
    this.detailsOpen = false;
    this.selectionBox?.close();
    this.name.set_value("");
    this.writerModel.set_value("");
    this.reviewerModel.set_value("");
    this.criteria.set_value("");
    this.formSettings(cx, this.form);
    cx.spawn(async (cx) => {
      await cx.sleep(0);
      this.name.focus();
    });
    cx.notify();
  }

  formSettings(cx, form) {
    const path = form.path;
    const request = {};
    form.settingsRequest = request;
    form.loading = true;
    form.settingsError = null;
    cx.spawn(async (cx) => {
      try {
        const { settingsData } = await readSettings(path);
        if (this.form !== form || form.settingsRequest !== request) return;
        const roller = taskDefaults(settingsData);
        form.writer = roller.writer.tool;
        form.reviewer = roller.reviewer.tool;
        this.writerModel.set_value(roller.writer.model === DEFAULT ? "" : roller.writer.model);
        this.reviewerModel.set_value(roller.reviewer.model === DEFAULT ? "" : roller.reviewer.model);
      } catch (e) {
        if (form.settingsRequest === request) form.settingsError = e.message;
      } finally {
        if (form.settingsRequest === request) form.loading = false;
        cx.notify();
      }
    });
  }

  saveForm(cx) {
    const form = this.form;
    if (!form || form.loading || form.settingsError || this.busy.has("form")) return;
    const name = this.name.value().trim();
    if (!name) {
      form.error = t("Enter a task name.");
      return cx.notify();
    }
    const fields = {
      name,
      writer: { tool: form.writer, model: this.writerModel.value().trim() || DEFAULT },
      reviewer: { tool: form.reviewer, model: this.reviewerModel.value().trim() || DEFAULT },
      dependsOn: [...form.dependsOn],
      criteria: this.criteria.value().split(/\r?\n/).map((s) => s.trim()).filter(Boolean).map((s) => ({ name: s, completed: false })),
    };
    if (![fields.writer.model, fields.reviewer.model].every(modelValid)) {
      form.error = t("Enter a valid model name.");
      return cx.notify();
    }
    form.error = null;
    this.operation(cx, "form", async (cx) => {
      try {
        if (!projects().some((p) => p.path === form.path)) throw new Error(t("The project is no longer open."));
        await this.write(cx, form.path, "add", fields);
      } catch (e) {
        form.error = String(e?.message ?? e);
        throw e;
      }
      if (this.form === form) this.form = null;
    });
  }

  cardKey(e, cx, k) {
    // Keep keyboard activation available during drag state.
    this.dragged = false;
    if (e.key !== "left" && e.key !== "right") return;
    cx.stop_propagation();
    const i = COLUMNS.findIndex(([a]) => a === k.task.stage) + (e.key === "left" ? -1 : 1);
    if (!COLUMNS[i]) return;
    const { path, task } = k;
    const target = COLUMNS[i][0];
    const a = keyTask(path, task.number);
    if (this.busy.has(a)) return;
    const previous = this.focusHandle.get(keyFocus(path, task.number, task.stage));
    if (!previous) return this.move(cx, k, target);
    this.held.add(previous);
    this.operation(cx, a, async (cx) => {
      let wasMoved = false;
      try {
        await this.write(cx, path, "move", task.number, target);
        wasMoved = true;
      } finally {
        cx.spawn((cx) => this.transferFocus(cx, previous, keyFocus(path, task.number, target), wasMoved));
      }
    });
  }

  // Move focus after a successful move if the visible screen still has that card focused.
  async transferFocus(cx, previous, next, wasMoved) {
    if (wasMoved) {
      // Create the destination handle before rendering the moved card.
      for (let n = 0; n < 30 && !this.focusHandle.has(next); n++) await cx.sleep(100);
      await cx.sleep(100);
      if (this.held.has(previous) && visible() && previous.is_focused()) this.focusHandle.get(next)?.focus();
    }
    // The set no longer contains handles released by close.
    if (this.held.delete(previous) && ![...this.focusHandle.values()].includes(previous)) previous.release();
  }

  drag(e, cx) {
    const s = this.moving;
    if (!s) return;
    if (e.pressed_button !== "left") {
      this.moving = null;
      return cx.notify();
    }
    if (!s.active && Math.hypot(e.position.x - s.x, e.position.y - s.y) > 6) {
      s.active = true;
      cx.notify();
    }
  }

  // Resolve the destination column using current bounds, scroll position and clipping.
  // Read the drop outcome on the next turn regardless of event order.
  drop(cx) {
    const s = this.moving;
    if (!s) return;
    // Suppress the click emitted after dragging.
    this.dragged = s.active;
    cx.spawn(async (cx) => {
      await cx.sleep(0);
      if (this.moving !== s) return;
      this.moving = null;
      // Agent drops target cards. Card drops target columns.
      const k = s.active && s.dropped ? this.find(s.agent ? s.dropped : s) : null;
      if (k && layoutScreen() === "tasks") {
        if (s.agent) this.dragAgent(cx, k, s.agent, s.dropped.seen);
        else this.move(cx, k, s.dropped);
      }
      cx.notify();
    });
  }

  // Index agents and names once per board render.
  indexBy() {
    const terminalList = new Map(terminals().map((colors) => [colors.address, colors]));
    const live = new Set([...terminalList.values()].filter(agentTerminal).map((colors) => colors.address));
    const all = allLocalAgents();
    this.directory = { terminalList, live, all,
      addressOf: new Map(all.filter((a) => live.has(a.address)).map((a) => [a.address, a])),
      spaceList: new Map(projects().map((p) => [p.path, new Set(p.spaceList)])) };
  }

  cardAgent(path, address) {
    const agent = this.directory.addressOf.get(address);
    return agent && this.directory.spaceList.get(path)?.has(agent.space) ? agent : null;
  }

  // A pending question overrides the agent's reported state.
  chip(id, agent) {
    return agentChip(id, { tool: programTool(agent.program), name: agentLabel(agent, this.directory.terminalList),
      state: this.asking.has(agent.address) ? "blocked" : agent.status, tooltip: terminalText(agent) })
      .on_click((_e, cx) => this.openTerminal(cx, agent));
  }

  cardButton(el) {
    return el.w_full().h_auto().min_h(36).py(4).text_size(13);
  }

  card(k, all) {
    const colors = color();
    const { path, task, board } = k;
    const a = keyTask(path, task.number);
    const selected = this.selection && keyTask(this.selection.path, this.selection.number) === a;
    const pending = lock(board, task);
    const questionAddress = task.question?.agent ?? task.writerAgent;
    const writer = this.cardAgent(path, task.writerAgent);
    const reviewer = task.stage === "review" ? this.cardAgent(path, task.reviewerAgent) : null;
    const agentList = task.stage === "done" ? [] : [writer, reviewer].filter(Boolean);
    const resume = this.resumeButtons(k);
    const target = this.moving?.agent && this.moving.active && this.moving.card === a;
    let open = Button.new(`card-open-${a}`).accessibility_label(`T-${task.number}, ${task.name}`)
      .flex().flex_col().items_start().w_full().rounded(radius("chip")).cursor_pointer()
      .border_1().border_color("#00000000").focus((s) => s.border_color(colors.focusStroke))
      .on_key_down((e, cx) => this.cardKey(e, cx, k))
      .on_click((_e, cx) => {
        if (this.dragged) this.dragged = false;
        else this.select(k, cx);
      });
    const focusHandle = this.focusHandle.get(keyFocus(path, task.number, task.stage));
    if (focusHandle) open = open.track_focus(focusHandle);
    const surface = v_flex().id(`card-${a}`).flex_none().p(12).rounded(radius("innerCard")).bg(colors.raised).border_1().border_color(colors.border);
    // Draw cards lighter than their columns and overlay the selection border.
    return glassCard(surface, { selected: true, kind: "innerCard" })
      .when(Boolean(selected || target), (el) => el.border_color(colors.accent))
      .hover((s) => s.border_color(selected || target ? colors.accent : colors.muted))
      .when(target, (el) => el.border_dashed())
      .when(this.moving?.active && !this.moving.agent && keyTask(this.moving.path, this.moving.number) === a, (el) => el.opacity(0.35))
      .on_mouse_down("left", (e, cx) => {
        cx.stop_propagation();
        this.dragged = false;
        this.moving = { path, number: task.number, x: e.position.x, y: e.position.y, active: false, target: null };
      })
      .on_window_mouse_move((e, cx) => {
        const d = this.moving;
        if (!d?.agent) return;
        const p = e.local_position;
        const inside = p.x >= 0 && p.y >= 0 && p.x <= e.bounds.width && p.y <= e.bounds.height;
        if (inside === (d.card === a)) return;
        d.card = inside ? a : null;
        cx.notify();
      })
      .on_mouse_up("left", () => { if (this.moving?.agent) this.moving.dropped = { path, number: task.number, seen: seenLink(task) }; })
      .child(open.child(v_flex().w_full().items_start().line_height("20px")
        .child(h_flex().w_full().justify_between().gap(8).text_size(12).line_height("18px").text_color(colors.muted)
          .child(div().flex_none().font_family("JetBrains Mono").child(`T-${task.number}`))
          .when(all, (el) => el.child(div().min_w_0().truncate().child(projectLabel(path)))))
        .child(div().w_full().font_medium().text_color(colors.foreground).child(task.name))))
      .children(agentList.map((agent) => this.chip(`card-chip-${a}-${agent.address}`, agent).w_full().mt(4)))
      .when(!agentList.length, (el) => el.child(div().pt(8).text_size(13).text_color(colors.muted)
        .child(task.writer ? t(task.stage === "done" ? "Writer: {tool}" : "Will write: {tool}", { tool: toolLabel(task.writer) }) : t("assignment|No writer selected"))))
      .when(Boolean(pending), (el) => el.child(div().pt(8).text_size(13).text_color(colors.blocked).child(t("T-{number} must finish first", { number: pending }))))
      .when(resume.length > 0, (el) => el.child(v_flex().pt(8).gap(8).children(resume)))
      .when(this.starting.has(a), (el) => el.child(div().pt(8).text_size(13).text_color(colors.accent).child(t("Starting…"))))
      .when(Boolean(task.question), (el) => el
        .child(div().py(8).text_size(13).text_color(colors.foreground).child(task.question.text))
        .child(v_flex().pt(4).gap(8).children(task.question.options.length
          ? task.question.options.map((s, i) => this.cardButton(button(`card-reply-${a}-${i}`, div().min_w_0().child(s),
            (cx) => this.sendReply(cx, k, s, questionAddress), { primary: i === 0, closed: this.busy.has(a) })).accessibility_label(s))
          : [this.cardButton(button(`card-type-${a}`, t("Write reply"), (cx) => this.select(k, cx)))])))
      .when(task.stage === "waiting" && !task.question, (el) => el.child(div().pt(8).child(this.cardButton(
        button(`card-done-${a}`, t("Mark done"), (cx) => this.move(cx, k, "done"), { primary: true, closed: this.busy.has(a) })))))
      .when(this.cardError.has(a) && this.cardError.get(a) !== t("T-{number} must finish first", { number: pending }), (el) => el
        .child(div().pt(8).text_size(13).text_color(colors.blocked).child(this.cardError.get(a))))
      .when(this.cardError.get(a) === t(PERMISSION_WAIT) && Boolean(this.cardAgent(path, questionAddress)), (el) => el.child(div().pt(4)
        .child(link(`card-permission-${a}`, terminalText(this.cardAgent(path, questionAddress)), (cx) => this.openTerminal(cx, this.cardAgent(path, questionAddress))))));
  }

  column([stage, name], cards, all) {
    const colors = color();
    const s = this.moving;
    const target = s?.active && !s.agent && s.target === stage;
    const isWaitingColumn = stage === "waiting";
    const surface = v_flex().id(`column-${stage}`).flex_1().flex_basis(0).min_w(160).p(8).rounded(radius("panel")).bg(colors.surface)
      .border_1().border_color("#00000000");
    return glassCard(surface, { kind: "panel" })
      .when(Boolean(target || isWaitingColumn), (el) => el.border_color(target ? colors.accent : colors.columnOrder))
      .when(target, (el) => el.border_dashed())
      .on_window_mouse_move((e, cx) => {
        const d = this.moving;
        if (!d || d.agent) return;
        const p = e.local_position;
        const inside = p.x >= 0 && p.y >= 0 && p.x <= e.bounds.width && p.y <= e.bounds.height;
        if (inside === (d.target === stage)) return;
        d.target = inside ? stage : null;
        cx.notify();
      })
      .on_mouse_up("left", () => { if (this.moving && !this.moving.agent) this.moving.dropped = stage; })
      .child(h_flex().flex_none().justify_between().gap(8).px(4).pb(12)
        .child(heading(t(name)).min_w_0().truncate().when(isWaitingColumn, (el) => el.text_color(colors.blocked)))
        .child(div().flex_none().text_color(colors.muted).child(String(cards.length))))
      .child(v_flex().gap(8)
        .children(cards.map((k) => this.card(k, all)))
        .when(!cards.length, (el) => el.child(div().px(4).py(8).text_size(13).text_color(colors.muted).child(t("No cards")))));
  }

  picker(id, name, options, selected, select, drawOption) {
    return this.selectionBox.draw(id, name, options, selected, select, drawOption);
  }

  stepList(task) {
    const colors = color();
    const isAsking = task.stage === "waiting";
    const previous = task.previousStage ?? "review";
    // An approval advances to the approver. An interim question stays at its original stage.
    const n = !isAsking ? STEP[task.stage] : awaitingApproval(task) ? 3 : STEP[previous];
    const steps = [["Planner", t("Manager")], ["Writer", toolLabel(task.writer)], ["Reviewer", toolLabel(task.reviewer)], ["Approver", t("You")]];
    return v_flex().pt(8).pb(24).children(steps.map(([role, who], i) => {
      const done = i < n;
      const now = i === n;
      const c = done ? colors.done : now ? (isAsking ? colors.blocked : colors.accent) : colors.muted;
      const last = i === steps.length - 1;
      return h_flex().items_stretch().gap(8)
        .child(v_flex().w(20).flex_none().items_center().pt(4)
          .child(div().size(12).flex_none().rounded(pill(12, 6)).border_2().border_color(c).when(done || now, (el) => el.bg(c)))
          .when(!last, (el) => el.child(div().flex_1().w(2).mt(4).bg(colors.track))))
        .child(v_flex().flex_1().min_w_0().when(!last, (el) => el.pb(16))
          .child(div().child(t(role)))
          .child(div().truncate().text_color(colors.muted).child(who)))
        .child(div().flex_none().text_color(colors.muted).child(done ? t("Done") : !now ? "" : isAsking ? t("stage|Waiting for you") : t("Their turn")));
    })).text_size(13);
  }

  details(k) {
    const colors = color();
    const { path, task, board } = k;
    const a = keyTask(path, task.number);
    const busy = this.busy.has(a);
    const agentList = projectAgentTerminals(path);
    const writer = projectAgent(path, task.writerAgent);
    const writerName = writer ? selectionLabel(writer) : task.writerAgent;
    const writerOpen = writer || findAgent(task.writerAgent);
    const questionAddress = task.question?.agent ?? task.writerAgent;
    const replyCard = task.question ? { k, address: questionAddress, key: questionIdentity(path, task) } : null;
    const draft = this.drafts.take(path, task);
    const asker = task.question ? projectAgent(path, questionAddress) : null;
    this.renderedReplyCard = replyCard;
    const linked = writer ?? projectAgent(path, task.reviewerAgent);
    const canTakeOver = agentList.filter((x) => programTool(x.program) && x.address !== task.writerAgent);
    const pending = lock(board, task);
    const next = !pending && !this.asking.has(writer?.address) && writer?.status !== "blocked" ? NEXT[task.stage] : null;
    const row = (name, content) => h_flex().items_start().gap(8)
      .child(div().w(80).flex_none().py(8).text_color(colors.muted).child(name))
      .child(div().flex_1().min_w_0().child(content));
    const subheading = (text) => div().font_medium().child(text);
    return glassCard(v_flex().id("task-details").flex_none().p(16).rounded(radius("card")).bg(colors.raised).border_1().border_color(colors.border))
      .child(heading(task.name))
      .child(v_flex().gap(8).py(16).text_size(13)
        .child(row(t("Stage"), this.picker("stage", t("Stage"), COLUMNS.map(([k, name]) => [k, t(name)]), task.stage, (stage, cx) => this.move(cx, k, stage), { closed: busy })))
        .when(task.dependsOn.length > 0, (el) => el.child(row(t("Depends on"), v_flex().py(8).children(task.dependsOn.map((number) => {
          const g = board.tasks.find((x) => x.number === number);
          return div().child(`T-${number} ${g?.name ?? ""}${g?.stage === "done" ? ` (${t("done")})` : ""}`);
        })))))
        .when(!writer && task.stage !== "done" && agentList.length > 0, (el) => el.child(row(t("Agent"),
          this.picker("agent-link", t("Agent"), agentList.map((x) => [x.address, selectionLabel(x)]), null,
            (address, cx) => this.linkAgent(cx, k, agentList.find((x) => x.address === address)), { closed: busy, empty: t("Link agent") })))))
      .when(Boolean(task.question), (el) => el.child(v_flex().gap(8).p(12).mb(16).rounded(radius("innerCard")).bg(colors.blockbg)
        .child(label(questionAddress ? t("{agent} asks", { agent: agentLabel(questionAddress) }) : t("No agent linked")))
        .child(div().font_medium().child(task.question.text))
        .child(order().children(task.question.options.map((s, i) => button(`reply-${i}`, div().min_w_0().child(s),
          (cx) => this.sendReply(cx, k, s, questionAddress), { primary: i === 0, closed: busy }).h_auto().min_h(36).py(4).max_w_full().accessibility_label(s))))
        .when(Boolean(draft), (el) => el.child(this.space(Input.new(draft)).w_full()))
        .child(order()
          .child(button("reply-send", t("Send"), (cx) => this.freeReply(cx, replyCard.key), { closed: busy }))
          .when(this.cardError.get(a) === t(PERMISSION_WAIT) && Boolean(asker), (el) => el
            .child(button("reply-terminal", terminalText(asker), (cx) => this.openTerminal(cx, asker)))))))
      .when(this.cardError.has(a), (el) => el.child(message(t("Action failed"), this.cardError.get(a), { error: true, kind: "innerCard" }).mb(16)))
      .child(subheading(t("Handoff")))
      .child(this.stepList(task))
      .when(Boolean(next), (el) => el.child(order().pb(16).child(button("next", t(next[1]),
        (cx) => this.move(cx, k, next[0]), { primary: true, closed: busy }))))
      .child(subheading(t("Acceptance criteria")))
      .child(v_flex().pt(8).pb(16).text_size(13)
        .children(task.criteria.map((o, i) => Button.new(`criterion-${i}`)
          .flex().flex_none().items_start().gap(8).py(4).rounded(radius("chip")).cursor_pointer()
          .border_1().border_color("#00000000").text_color(colors.foreground)
          .hover((s) => s.bg(colors.hover)).focus((s) => s.border_color(colors.focusStroke))
          .accessibility_label(`${o.name}, ${o.completed ? t("criterion|done") : t("not done")}`)
          .on_click((_e, cx) => this.change(cx, k, "markCriterion", i, o.name, !o.completed))
          .child(icon(o.completed ? "ok" : "box", 18).text_color(o.completed ? colors.done : colors.foreground))
          .child(div().flex_1().min_w_0().child(o.name))))
        .when(!task.criteria.length, (el) => el.child(label(t("No criteria")))))
      .child(order().gap(8)
        .when(Boolean(linked), (el) => el.child(button("terminal-open", terminalText(linked), (cx) => this.openTerminal(cx, linked))))
        .child(button("details-close", t("Close"), (cx) => this.select(null, cx))))
      .child(v_flex().gap(8).mt(16).pt(16).border_t_1().border_color(colors.border)
        .child(label(writerName ? t(writerOpen ? "Writer agent {name}" : "Writer agent {name} is not open", { name: writerName }) : t("No writer agent linked")))
        .child(order()
          .when(!writer && !task.writerAgent && Boolean(task.writer) && task.stage !== "done", (el) => el.child(
            button("agent-launch", this.starting.has(a) ? t("Starting…") : busy ? t("Wait…") : t("Start agent"), (cx) => this.launchAgent(cx, k),
              { primary: true, closed: busy || this.starting.has(a) || Boolean(pending) })))
          .children(this.resumeButtons(k))
          .child(button("handoff", this.handoff ? t("Cancel") : t("Hand off"), (cx) => { this.handoff = !this.handoff; cx.notify(); }))
          .when(Boolean(linked), (el) => el.child(button("terminal-beside", t("Open below board"), (cx) => this.terminalBeside(cx, linked)))))
        .when(this.approval?.a === a, (el) => el.child(instructionsBox(this.approval.instructions, settingsFile(path), (cx) => {
          const { path, instructions, role, resume } = this.approval;
          approveInstructions(path, instructions);
          this.launchAgent(cx, k, role, resume);
        }, (cx) => { this.approval = null; cx.notify(); })))
        .when(Boolean(pending), (el) => el.child(label(t("T-{number} must finish before this can start.", { number: pending }))))
        .when(this.handoff, (el) => el
          .child(label(t("New writer tool (the old agent stays open)")))
          .child(order().children(TOOLS.map((x) => option(`handoff-${x}`, TOOL_TITLE[x], false, (cx) => this.handoffTool(cx, k, x), { tool: x }))))
          .child(label(canTakeOver.length ? t("Or hand off to an open agent") : t("No other open agent to take over")))
          .child(order().children(canTakeOver.map((x) => option(`handoff-agent-${x.address}`, selectionLabel(x), false, (cx) => this.linkAgent(cx, k, x))))))
        .child(this.removalApproval
          ? v_flex().gap(8)
            .child(div().text_color(colors.blocked).child(t("Delete T-{number}?", { number: task.number })))
            .child(order()
              .child(button("delete-yes", t("Delete"), (cx) => {
                this.removalApproval = false;
                this.change(cx, k, "remove");
              }, { primary: true }))
              .child(button("delete-no", t("Cancel"), (cx) => { this.removalApproval = false; cx.notify(); })))
          : order().child(link("remove", t("Delete task"), (cx) => { this.removalApproval = true; cx.notify(); }))));
  }

  // Multiline inputs use the inner card radius.
  space(input, many = false) {
    const colors = color();
    const r = radius(many ? "innerCard" : "space");
    return glassArea(h_flex().min_h(36).px(12).py(4).items_center().rounded(r).border_1().border_color(colors.border).bg(colors.raised), r)
      .child(input.flex_1().text_color(colors.foreground));
  }

  // The compact form shows name, project and actions. Details exposes model, reviewer, dependencies and criteria.
  formRow() {
    const colors = color();
    const form = this.form;
    const tasks = this.access.board(form.path)?.tasks ?? [];
    const selection = (spaceName, select) => order().children(TOOLS.map((x) =>
      option(`form-${spaceName}-${x}`, TOOL_TITLE[x], form[spaceName] === x, (cx) => { select(x); cx.notify(); }, { tool: x })));
    const closed = this.busy.has("form") || form.loading || Boolean(form.settingsError);
    const body = v_flex().id("task-form").flex_none().gap(8).pb(16)
      .child(h_flex().items_start().flex_wrap().gap(8)
        // Give the name its own row in a narrow window.
        .child(this.space(Input.new(this.name)).flex_1().min_w(240))
        // Hide the target selector while it matches the selected project.
        .when(selectedProject()?.path !== form.path, (el) => el.child(div().w(150).flex_none()
          .child(this.picker("form-project", t("Project"), projects().map((p) => [p.path, p.name]), form.path, (path, cx) => this.selectFormProject(cx, form, path)))))
        .child(button("form-add", this.busy.has("form") ? t("Wait…") : t("Add to plan"), (cx) => this.saveForm(cx), { primary: true, closed }))
        .child(button("form-cancel", t("Cancel"), (cx) => { this.form = null; cx.notify(); }))
        .child(button("form-details", t("Details"), (cx) => { this.detailsOpen = !this.detailsOpen; cx.notify(); })
          .aria_selected(this.detailsOpen)))
      .when(form.loading, (el) => el.child(label(t("Reading project settings…"))))
      .when(Boolean(form.settingsError), (el) => el.child(message(t("Couldn't read project settings"), form.settingsError, { error: true, kind: "innerCard" })))
      .when(Boolean(form.error), (el) => el.child(message(t("Couldn't add the task"), form.error, { error: true, kind: "innerCard" })))
      .when(this.detailsOpen && !form.loading && !form.settingsError, (el) => el.child(glassCard(v_flex().gap(8).p(16).rounded(radius("innerCard"))
        .bg(colors.surface).border_1().border_color(colors.border), { kind: "innerCard" })
        .child(label(t("Writer")))
        .child(selection("writer", (x) => {
          form.writer = x;
          if (form.reviewer === x) form.reviewer = TOOLS.find((y) => y !== x);
        }))
        .child(this.space(Input.new(this.writerModel)))
        .child(label(t("Reviewer")))
        .child(selection("reviewer", (x) => { form.reviewer = x; }))
        .child(this.space(Input.new(this.reviewerModel)))
        .when(tasks.length > 0, (el) => el.child(label(t("Prerequisite"))).child(order().children(tasks.map((g) =>
          option(`form-dependsOn-${g.number}`, `T-${g.number} ${g.name}`, form.dependsOn.includes(g.number), (cx) => {
            form.dependsOn = form.dependsOn.includes(g.number) ? form.dependsOn.filter((n) => n !== g.number) : [...form.dependsOn, g.number];
            cx.notify();
          })))))
        .child(label(t("Criteria")))
        .child(this.space(Textarea.new(this.criteria).h(96), true))));
    // Give the form a readable surface above the wallpaper.
    return glassEnabled() ? glassCard(body.p(16).mb(12)) : body;
  }

  // List unassigned agents that do not manage other agents.
  freeStrip(data) {
    const colors = color();
    const selected = selectedProject();
    const spaceList = new Set((selected ? [selected] : projects()).flatMap((p) => p.spaceList));
    const everything = this.directory.all;
    const linked = new Set(data.tasks.filter((k) => k.task.stage !== "done")
      .flatMap((k) => [k.task.writerAgent, k.task.reviewerAgent]));
    const managing = new Set(everything.map((a) => a.parent));
    const list = everything.filter((a) => spaceList.has(a.space) && programTool(a.program) && !linked.has(a.address) && !managing.has(a.address));
    if (!list.length) return null;
    const strip = h_flex().id("free").flex_none().flex_wrap().items_center().gap(12).px(12).py(8).mb(12).rounded(radius("card"))
      .border_1().border_color(colors.muted).text_size(13);
    return glassCard(strip).border_dashed().border_color(colors.muted)
      .child(t("Not linked to a task"))
      .children(list.map((agent) => agentChip(`free-${agent.address}`, {
        tool: programTool(agent.program), name: agentLabel(agent, this.directory.terminalList), state: this.asking.has(agent.address) ? "blocked" : agent.status,
        press: (e) => { this.moving = { agent: agent.address, x: e.position.x, y: e.position.y, active: false, card: null }; },
      }).flex_none().on_click((_e, cx) => {
        if (this.dragged) this.dragged = false;
        else this.openTerminal(cx, agent);
      })))
      .child(div().text_color(colors.muted).child(t("Drag onto a card")));
  }

  body(data) {
    if (data.state === "loading") return skeleton();
    if (data.state === "error") return message(t("Couldn't open the board"), data.errors[0].message, { error: true });
    const selected = selectedProject();
    if (data.state === "empty") return selected || projects().length
      ? message(selected ? t("No tasks in this project") : t("No tasks yet"), t("Add the first card with “New task”."))
      : message(t("No projects yet"), t("Add a project before adding tasks."), {
        action: button("task-project", t("Add new project"), () => openNewProject(), { primary: true }),
      });
    const height = globalThis.window.viewport_size().height / settings().zoom;
    return h_flex().id("board").w_full().min_w_0().gap(12)
      // Use equal column heights in board mode and content heights in split mode.
      .when(isTerminalOpen(), (el) => el.items_start()).when(!isTerminalOpen(), (el) => el.items_stretch()).min_h(Math.round(isTerminalOpen() ? 248 : Math.min(560, height * 0.64)))
      .overflow_x_scroll()
      .children(COLUMNS.map((s) => this.column(s, data.tasks.filter((k) => k.task.stage === s[0]), !selected)));
  }

  render(cx) {
    if (visible()) this.access.sync(cx);
    const colors = color();
    // Keep the previous view visible during a refresh.
    let data = this.access.read();
    const selection = selectedProject()?.path ?? "";
    if (data.state !== "loading") this.lastData = { selection, data };
    else if (this.lastData?.selection === selection) data = this.lastData.data;
    this.asking = new Set(data.tasks.filter((k) => k.task.question).map((k) => k.task.question.agent ?? k.task.writerAgent));
    const detail = this.find(this.selection);
    this.renderedReplyCard = null;
    this.indexBy();
    // Place task details above the board in a narrow window.
    const narrow = this.width > 0 && this.width - 2 * pagePadding() < 852;
    const panel = detail ? div().flex_none().when(!narrow, (el) => el.w(280)).when(narrow, (el) => el.w_full()).child(this.details(detail)) : null;
    const board = div().min_w_0().when(!narrow, (el) => el.flex_1()).when(narrow, (el) => el.w_full()).child(this.body(data));
    const content = narrow ? v_flex().flex_none().gap(12) : h_flex().flex_none().w_full().items_start().gap(12);
    if (narrow && panel) content.child(panel);
    content.child(board);
    if (!narrow && panel) content.child(panel);
    return v_flex().id("tasks").size_full().min_w_0().text_size(14).line_height("20px").text_color(colors.foreground)
      .on_size_change(({ width }, cx) => {
        const next = Math.round(width / settings().zoom);
        if (next === this.width) return;
        this.width = next;
        cx.notify();
      })
      .on_window_mouse_move((e, cx) => this.drag(e, cx))
      .on_window_mouse_up("left", (_e, cx) => this.drop(cx))
      .on_key_down((e, cx) => {
        if (e.key !== "escape") return;
        if (this.selectionBox.isOpen) this.selectionBox.close();
        else if (this.form) this.form = null;
        else if (this.selection) this.selection = null;
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .child(v_flex().id("task-scroll").size_full().overflow_y_scrollbar().p(pagePadding())
        .child(v_flex().flex_none().w_full()
          .on_size_change(({ height }) => { this.contentHeight = Math.round(height / (settings().zoom ?? 1)); })
        .when(data.state === "full" && data.errors.length > 0, (el) => el.child(message(t("A board couldn't be opened"),
          data.errors.map((h) => h.message).join(" "), { error: true }).flex_none().mb(16)))
        .when(Boolean(this.form), (el) => el.child(this.formRow()))
        .when(data.state === "full", (el) => {
          const strip = this.freeStrip(data);
          return strip ? el.child(strip) : el;
        })
        .child(content)));
  }
}
