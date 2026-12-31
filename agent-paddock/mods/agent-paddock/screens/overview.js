import { t } from "../core/language.js";
import { awaitingApproval } from "../core/task-state.js";
// Show waiting items, agents, projects, usage and writer distribution.
import { div, PathBuilder } from "gpui-kit";
import { h_flex, v_flex, Button, InputState, Input } from "gpui-base";
import { checking, exec, notify, panes, readTextFile, run, settings, window } from "herdr";
import {
  TOOLS, waiting, noCommits, hasRepository, STATES, GIT_STATE, GIT_LOG,
  parseGit, gitError, gitCommand, clearGit, programTool, schemaRows,
} from "../core/summary.js";
import { timeAgo } from "../core/duration.js";
import { BoardAccess } from "../shared/board.js";
import { replyQuestion, allLocalAgents, projectAgent } from "../shared/reply.js";
import { watchQuota } from "../shared/quota-data.js";
import { quotaHeading, quotaContent, quotaNote } from "../shared/quota-view.js";
import { goToScreen, activeScreen, listState, platform, projectLabel, projects, selectProject, selectedProject, openNewProject } from "../shared/project.js";
import { pendingItems } from "../shared/notifications.js";
import { shouldClear, Drafts } from "../core/interaction.js";
import { questionIdentity } from "../core/speed.js";
import { agentLabel, agentChip, key, toolLabel, toolSquare, link, heading, glassEnabled, glassArea, glassSection, glassLabel, glassCard, glassNote, button, statePoint, skeleton, radius, message, pagePadding } from "../shared/components.js";
import { TOOL_TITLE, STATE_TITLE, METRICS, color } from "../shared/theme.js";

const VIEW = "agent-paddock.overview.view";
const GIT_INTERVAL = 30_000;
const WIDE = 712;
const RIGHT = 288;
// Connect flow lines to the center of each row.
const ROW = 72;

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

// A heading without a card sits directly on the background.
const section = (id, name, right = null, height = null, { withoutCard = false } = {}) => v_flex().id(id).flex_none().min_w_0()
  .child(h_flex().items_center().justify_between().gap(12).when(Boolean(height), (el) => el.h(height)).mb(12)
    .child(withoutCard ? glassLabel(heading(name)) : heading(name))
    .when(Boolean(right), (el) => el.child(right)));

const visible = () => window()?.visible === true && activeScreen() === "overview";

// An open agent links to its terminal. A dashed node represents an absent agent.
function node(id, agent, tool, top, bottom, isWaiting = false) {
  const colors = color();
  const row = () => div().w_full().min_w_0().truncate();
  const content = v_flex().w_full().min_w_0().items_start().line_height("20px")
    .child(h_flex().w_full().items_center().gap(8).min_w_0()
      .when(Boolean(agent), (el) => el.child(toolSquare(tool)))
      .child(div().min_w_0().truncate().when(Boolean(agent), (el) => el.font_medium()).child(top)))
    .child(row().text_color(colors.muted).child(bottom));
  if (!agent) return v_flex().w_full().px(12).py(8).rounded(radius("innerCard")).border_1().border_dashed()
    .border_color(colors.border).text_size(13).text_color(colors.muted).child(content);
  const box = glassCard(Button.new(id).flex().flex_col().w_full().px(12).py(8).rounded(radius("innerCard")).cursor_pointer()
    .bg(colors.raised).border_1().border_color(isWaiting ? colors.blocked : colors.border).text_size(13).text_color(colors.foreground)
    .hover((s) => s.border_color(colors.muted)).focus((s) => s.border_color(colors.focusStroke))
    .accessibility_label(`${top}, ${bottom}, ${isWaiting ? t(STATE_TITLE.blocked) : t(STATE_TITLE[agent.status] ?? t("Open"))}`)
    .on_click(() => goToTerminal(agent))
    .child(content), { selected: true, kind: "innerCard" });
  return isWaiting ? box.border_color(colors.blocked) : box;
}

export default class Overview {
  init(cx) {
    this.view = localStorage.getItem(VIEW) === "table" ? "table" : "schema";
    this.width = 0;
    this.git = new Map();
    this.busy = new Set();
    this.replyError = new Map();
    // Keep each reply input with the target shown when drawing it.
    this.drafts = new Drafts();
    this.rendered = new Map();
    this.access = new BoardAccess(() => {
      const selected = selectedProject();
      if (selected) return [selected.path];
      return listState() === "loading" ? null : projects().map((p) => p.path);
    }, visible);
    this.lastData = null;
    watchQuota(cx, "overview");
    if (checking()) return;
    cx.timer.after(0, (cx) => this.probe(cx));
    cx.timer.every(250, (cx) => this.probe(cx));
  }

  close() { this.access.close(); }

  shown() {
    const selected = selectedProject();
    return selected ? [selected] : projects();
  }

  projectSpaces() { return new Map(this.shown().map((p) => [p.path, p.spaceList])); }

  // Watch boards and Git only while visible. Refresh on return.
  probe(cx) {
    if (!visible()) {
      this.access.close();
      for (const record of this.git.values()) record.time = -Infinity;
      return;
    }
    this.access.sync(cx);
    this.probeGit(cx);
    this.setupInput(cx);
  }

  // Preserve drafts when changing the project filter.
  setupInput(cx) {
    let hasChanged = false;
    for (const { path, task } of this.access.read().tasks) {
      hasChanged = this.drafts.install(path, task, (draftKey) => {
        const input = InputState.new({ placeholder: t("Write another reply") });
        input.on("submit", (_e, cx) => this.freeReply(cx, draftKey));
        return input;
      }) || hasChanged;
    }
    this.drafts.drop(this.access.read(), this.access.paths());
    if (hasChanged) cx.notify();
  }

  probeGit(cx) {
    if (listState() === "ready") clearGit(this.git, [...projects(), ...this.shown()].map((p) => p.path));
    const now = Date.now();
    for (const { path } of this.shown()) {
      let record = this.git.get(path);
      if (!record) this.git.set(path, record = { data: undefined, time: -Infinity, loading: false });
      if (record.loading || now - record.time < GIT_INTERVAL) continue;
      record.loading = true;
      record.time = now;
      cx.spawn(async (cx) => {
        const data = await this.readGit(path);
        record.loading = false;
        // Retry an interrupted read after returning.
        if (data === undefined) {
          record.time = -Infinity;
          return;
        }
        if (JSON.stringify(data) === JSON.stringify(record.data)) return;
        record.data = data;
        cx.notify();
      });
    }
  }

  // On Windows, git rev-parse can exit 128 for ownership errors. Treat it as a missing repository only when no ancestor contains .git.
  async gitFailed(path, git, result) {
    if (platform() !== "windows") return gitError(result.stderr, result.code);
    const repository = (await git(["rev-parse", "--git-dir"])).code === 0 || await hasRepository(path, readTextFile);
    return repository ? { error: true } : null;
  }

  // Return null for unavailable Git, an error for a failed read, or undefined for a stale request.
  async readGit(path) {
    const git = (args) => exec(...gitCommand(platform(), ["--no-optional-locks", "-C", path, ...args]), { timeout: 10_000 });
    try {
      const state = await git(GIT_STATE);
      if (state.code !== 0) return await this.gitFailed(path, git, state);
      if (noCommits(state.stdout)) return parseGit(state.stdout, "");
      if (!visible() || !this.shown().some((p) => p.path === path)) return undefined;
      const log = await git(GIT_LOG);
      return log.code === 0 ? parseGit(state.stdout, log.stdout) : await this.gitFailed(path, git, log);
    } catch (e) {
      return gitError(String(e?.message ?? e));
    }
  }

  sendReply(cx, k, text, expected) {
    const id = questionIdentity(k.path, k.task);
    if (this.busy.has(id)) return;
    this.busy.add(id);
    this.replyError.delete(id);
    cx.spawn(async (cx) => {
      try {
        await replyQuestion(cx, this.access, k.path, k.task, text.trim(), expected);
        const input = this.drafts.take(k.path, k.task);
        if (shouldClear(input?.value(), text)) input.set_value("");
      } catch (e) {
        this.replyError.set(id, String(e?.message ?? e));
      }
      this.busy.delete(id);
      cx.notify();
    });
    cx.notify();
  }

  freeReply(cx, id) {
    const card = this.rendered.get(id);
    const text = card && this.drafts.take(card.k.path, card.k.task)?.value();
    if (text?.trim()) this.sendReply(cx, card.k, text, card.address);
  }

  boardErrors(data) {
    return message(t("A board couldn't be opened"), data.errors.map((h) => h.message).join(" "), { error: true });
  }

  // Use a neutral notification card for an approval on completed work.
  pendingCard(calm) {
    const colors = color();
    return glassCard(v_flex().flex_none().w_full().p(16).rounded(radius("card")).border_1()
      .bg(calm ? colors.raised : colors.blockbg).border_color(calm ? colors.border : colors.blockLine), { warning: !calm });
  }

  onCard(tool, name, project, onRight) {
    const colors = color();
    return h_flex().w_full().justify_between().gap(12).text_size(13).text_color(colors.muted)
      .child(h_flex().items_center().gap(8).min_w_0()
        .child(toolSquare(tool))
        .child(div().min_w_0().truncate().child(`${name}, ${project}`)))
      .when(Boolean(onRight), (el) => el.child(div().flex_none().child(onRight)));
  }

  questionCard(k, now) {
    const colors = color();
    const { path, task } = k;
    const id = questionIdentity(path, task);
    const closed = this.busy.has(id);
    const address = task.question.agent ?? task.writerAgent;
    // Verify project membership because a terminal address can be reused.
    const agent = projectAgent(path, address);
    const input = this.drafts.take(path, task);
    this.rendered.set(id, { k, address });
    const description = task.question.description;
    return this.pendingCard(awaitingApproval(task))
      .child(this.onCard(programTool(agent?.program) ?? task.writer?.tool,
        agent ? agentLabel(agent) : address ?? t("No agent linked"), projectLabel(path), waiting(now - task.question.time)))
      .child(div().w_full().py(4).text_size(16).line_height("24px").font_medium().child(task.question.text))
      .when(Boolean(description || agent), (el) => el.child(h_flex().w_full().items_start().justify_between().gap(12)
        .child(quotaNote(description ?? "").flex_1().min_w_0())
        .when(Boolean(agent), (el) => el.child(link(`overview-terminal-${id}`, t("Open terminal"), () => goToTerminal(agent)).h(20)))))
      .child(h_flex().flex_wrap().gap(8).pt(12)
        // Wrap long choices within the card.
        .children(task.question.options.map((s, i) => button(`overview-reply-${id}-${i}`, div().min_w_0().child(s),
          (cx) => this.sendReply(cx, k, s, address), { primary: i === 0, closed })
          .h_auto().min_h(METRICS.button).py(4).max_w_full().accessibility_label(s)))
        .when(Boolean(input), (el) => el.child(h_flex().flex_1().flex_basis(180).min_w(180).gap(8)
          .child(glassArea(h_flex().flex_1().min_w_0().h(METRICS.button).px(12).items_center().rounded(radius("space"))
            .border_1().border_color(colors.border).bg(colors.raised)
            .child(Input.new(input).flex_1().text_color(colors.foreground))))
          .child(button(`overview-send-${id}`, t("Send"), (cx) => this.freeReply(cx, id), { closed })))))
      .when(this.replyError.has(id), (el) => el.child(quotaNote(this.replyError.get(id), true).pt(8)));
  }

  agentCard(agent, now) {
    const project = this.shown().find((p) => p.spaceList.includes(agent.space));
    return this.pendingCard(false)
      .child(this.onCard(programTool(agent.program), agentLabel(agent), project?.name ?? agent.space_name,
        Number.isFinite(agent.since) ? waiting(now - agent.since) : null))
      .child(div().py(4).text_size(16).line_height("24px").font_medium().child(t("The agent is waiting for you.")))
      .child(h_flex().pt(12).child(button(`overview-pending-${agent.address}`,
        agent.open === agent.address ? t("Open terminal") : t("Open parent terminal"), () => goToTerminal(agent), { primary: true })));
  }

  pendingSection(data, list, now) {
    const el = section("overview-pending", t("Waiting for you"), null, 36, { withoutCard: true });
    const state = listState();
    if (state === "loading" || data.state === "loading") return el.child(skeleton());
    if (state === "unavailable") el.child(message(t("Couldn't reach the agents"), t("Check that Herdr is running."), { error: true }));
    if (data.errors.length) el.child(this.boardErrors(data));
    if (!list.length) {
      return state === "unavailable" || data.errors.length ? el
        : el.child(message(t("Nothing is waiting for you"), t("Agents show up here when they ask a question or finish a job.")));
    }
    // Sort approvals below questions that block work.
    const approval = (b) => Number(b.kind === "question" && awaitingApproval(b.task));
    return el.child(v_flex().gap(12).children([...list].sort((a, b) => approval(a) - approval(b)).map((b) => (b.kind === "question" ? this.questionCard(b, now) : this.agentCard(b.agent, now)))));
  }

  // A pending board question takes precedence over the agent's reported state.
  currentState(agent) { return this.asking.has(agent.address) ? "blocked" : agent.status; }

  schema(data, width) {
    const colors = color();
    // Draw only tasks with a live agent.
    const rows = schemaRows(data.tasks, this.everything, this.projectSpaces())
      .filter((s) => s.writer || (s.task.stage === "review" && s.reviewer));
    if (!rows.length) return message(t("No agents working"), t("The manager and agents show up here when a task starts."), { kind: "innerCard" });
    // Choose the parent of most listed agents as the manager. It can belong to another project.
    const master = (s) => (s.writer ?? s.reviewer)?.parent;
    const counts = new Map();
    for (const s of rows) if (master(s)) counts.set(master(s), (counts.get(master(s)) ?? 0) + 1);
    const [managerAddress, managedTasks] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [];
    const manager = this.everything.find((a) => a.address === managerAddress) ?? null;

    const gap = Math.round(width * 0.11);
    const column = Math.floor((width - (manager ? 2 : 1) * gap) / (manager ? 3 : 2));
    const writerX = manager ? column + gap : 0;
    const reviewerX = writerX + column + gap;
    const percent = (value, full) => `${(value / full) * 100}%`;
    const height = rows.length * ROW;
    const lines = div().absolute().top(0).left(0).size_full();
    const draw = (x1, y1, x2, y2, c, truncated) => {
      const middle = percent((x1 + x2) / 2, width);
      let path = PathBuilder.stroke(2).move_to(percent(x1, width), percent(y1, height))
        .cubic_bezier_to(percent(x2, width), percent(y2, height), middle, percent(y1, height), middle, percent(y2, height));
      if (truncated) path = path.dash_array([6, 6]);
      lines.child(globalThis.window.paint_path(path.build(), c).absolute().top(0).left(0).size_full());
    };
    rows.forEach((s, i) => {
      const y = i * ROW + ROW / 2;
      const isWaiting = s.writer && this.currentState(s.writer) === "blocked";
      if (manager && master(s) === managerAddress) {
        draw(column, height / 2, writerX, y, !s.writer ? colors.track : isWaiting ? colors.blocked : colors[programTool(s.writer.program)] ?? colors.muted,
          Boolean(s.writer) && !isWaiting);
      }
      const review = s.task.stage === "review" && s.reviewer;
      draw(writerX + column, y, reviewerX, y, review ? colors[programTool(s.reviewer.program)] ?? colors.muted : colors.track, Boolean(review));
    });

    const assignSeats = (x, y, h, content) => div().absolute().top(y).left(x).w(column).h(h).flex().items_center().child(content);
    const space = div().relative().w(width).h(height).child(lines);
    if (manager) {
      space.child(assignSeats(0, 0, height, node("manager", manager, programTool(manager.program),
        TOOL_TITLE[programTool(manager.program)] ?? agentLabel(manager), t({ one: "Managing {n} task", other: "Managing {n} tasks" }, { n: managedTasks }), this.currentState(manager) === "blocked")));
    }
    rows.forEach(({ path, task, writer, reviewer }, i) => {
      const id = `${path}#${task.number}`;
      const review = task.stage === "review";
      space.child(assignSeats(writerX, i * ROW, ROW, node(`writer-${id}`, writer, programTool(writer?.program), toolLabel(task.writer),
        writer ? task.name : t("Writing done: {name}", { name: task.name }), writer ? this.currentState(writer) === "blocked" : false)));
      const branch = review ? reviewer : null;
      space.child(assignSeats(reviewerX, i * ROW, ROW, node(`reviewer-${id}`, branch, programTool(branch?.program),
        branch ? toolLabel(task.reviewer) : TOOL_TITLE[task.reviewer?.tool] ?? t("Not selected"),
        branch ? task.name : review ? t("No agent linked")
          : awaitingApproval(task) ? t("Review passed") : t("Up next"), branch ? this.currentState(branch) === "blocked" : false)));
    });

    return v_flex()
      .child(h_flex().gap(gap).pb(4).text_size(13).text_color(colors.muted)
        .children((manager ? ["Manager", "Writer", "Reviewer"] : ["Writer", "Reviewer"]).map((name) => div().w(column).child(t(name)))))
      .child(space);
  }

  // Group by project and state, with waiting projects first.
  table(agentList) {
    const colors = color();
    const cell = () => div().flex_1().flex_basis(0).min_w_0().px(8);
    const rows = this.shown().map((p) => ({ p, list: agentList.filter((a) => p.spaceList.includes(a.space)) }))
      .sort((a, b) => b.list.filter((x) => this.currentState(x) === "blocked").length - a.list.filter((x) => this.currentState(x) === "blocked").length);
    return v_flex()
      .child(h_flex().py(4).child(cell().text_size(13).text_color(colors.muted).child(t("Project")))
        .children(STATES.map((d) => cell().child(statePoint(d, { labeled: true })))))
      .children(rows.map(({ p, list }) => h_flex().items_start().py(8).border_t_1().border_color(colors.border)
        .child(cell().font_medium().truncate().child(p.name))
        .children(STATES.map((d) => cell().child(v_flex().gap(4).children(list.filter((a) => this.currentState(a) === d)
          .map((a) => agentChip(`table-${a.address}`, { tool: programTool(a.program), name: agentLabel(a), state: d })
            .w_full().on_click(() => goToTerminal(a)))))))));
  }

  agentSection(data, agentList, width) {
    const picker = key("overview-view", [["schema", t("Flow")], ["table", t("Table")]], this.view, (value, cx) => {
      this.view = value;
      localStorage.setItem(VIEW, value);
      cx.notify();
    }).flex_none();
    const el = section("overview-agentList", t("Agents"), picker);
    const state = listState();
    if (state === "loading" || data.state === "loading") return el.child(skeleton());
    if (state === "unavailable") return el.child(message(t("Couldn't show agents"), t("Couldn't get the agent list. Check that Herdr is running."), { error: true, kind: "innerCard" }));
    if (data.errors.length) el.child(this.boardErrors(data));
    if (this.view === "schema") return el.child(this.schema(data, width));
    return el.child(agentList.length ? this.table(agentList)
      : message(t("No agents working"), t("The manager and agents show up here when a task starts."), { kind: "innerCard" }));
  }

  distribution(data) {
    const colors = color();
    const el = section("overview-distribution", t("Who writes the tasks"));
    if (data.state === "loading") return el.child(skeleton());
    const shares = TOOLS.map((tool) => ({ tool, number: data.tasks.filter((k) => k.task.writer?.tool === tool).length }))
      .filter((p) => p.number);
    if (!shares.length) {
      return el.child(quotaNote(data.errors.length ? t("Couldn't calculate the split. Fix the board file.") : t("No tasks in this project."), data.errors.length > 0));
    }
    return el
      .child(h_flex().gap(4).h(8).children(shares.map((p) =>
        div().h(8).flex_grow(p.number).flex_basis(0).rounded(2).bg(colors[p.tool]))))
      .child(h_flex().flex_wrap().gap_x(12).gap_y(4).pt(8).text_size(13).text_color(colors.muted).children(shares.map((p) =>
        h_flex().items_center().gap(8).child(toolSquare(p.tool)).child(`${TOOL_TITLE[p.tool]} ${p.number}`))));
  }

  projectBox(p, data, everything, pending, now) {
    const colors = color();
    const tasks = data.tasks.filter((k) => k.path === p.path);
    const error = data.errors.find((h) => h.path === p.path);
    const shares = [["plan", "Plan", colors.track], ["in-progress", "In progress", colors.accent], ["review", "Review", colors.accent],
      ["waiting", "stage|Waiting for you", colors.blocked], ["done", "Done", colors.done]]
      .map(([stage, name, c]) => ({ stage, name, c, number: tasks.filter((k) => k.task.stage === stage).length }))
      .filter((s) => s.number);
    const working = everything.filter((a) => p.spaceList.includes(a.space) && this.currentState(a) === "working").length;
    const order = pending.filter((b) => (b.kind === "question" ? b.path === p.path : p.spaceList.includes(b.agent.space))).length;
    const git = this.git.get(p.path)?.data;
    const row = (text) => div().w_full().truncate().text_size(13).text_color(colors.muted).child(text);
    const branch = git?.branch ?? p.branch;
    const ne = git?.commit ? (now - git.commit.time < 60_000 ? git.commit.message : `${git.commit.message}, ${timeAgo(git.commit.time, now)}`) : t("No commits yet");
    const done = tasks.filter((k) => k.task.stage === "done").length;
    return glassCard(Button.new(`overview-project-${p.path}`).flex().flex_col().items_start().justify_start().flex_1().flex_basis(236).min_w(236)
      .p(16).rounded(radius("card")).bg(colors.raised).border_1().border_color(colors.border).cursor_pointer().text_color(colors.foreground)
      .hover((s) => s.border_color(colors.muted)).focus((s) => s.border_color(colors.focusStroke))
      .accessibility_label(t("Tasks of {name}", { name: p.name }))
      .on_click(() => {
        selectProject(p.path);
        goToScreen("tasks");
      })
      // Use a content column because Button resets line height.
      .child(v_flex().w_full().items_start().line_height("20px")
      .child(div().w_full().truncate().text_size(15).font_semibold().child(p.name))
      .when(Boolean(branch), (el) => el.child(div().w_full().truncate().text_size(12).font_family("JetBrains Mono").text_color(colors.muted).child(branch)))
      .when(git === undefined, (el) => el.child(row(t("Reading Git…"))))
      .when(Boolean(git?.error), (el) => el.child(row(t("Couldn't read Git")).text_color(colors.blocked)))
      .when(Boolean(git && !git.error), (el) => el
        .child(row(ne))
        .child(row(git.changedItem ? t({ one: "{n} uncommitted file", other: "{n} uncommitted files" }, { n: git.changedItem }) : t("No uncommitted files"))))
      .child(h_flex().w_full().gap(4).h(8).my(12).children(shares.map((s) =>
        div().h(8).flex_grow(s.number).flex_basis(0).rounded(2).bg(s.c).when(s.stage === "review", (el) => el.opacity(0.5)))))
      .child(error ? row(t("Couldn't read the board")).text_color(colors.blocked)
        : row(tasks.length ? t({ one: "{done} of {n} task done", other: "{done} of {n} tasks done" }, { n: tasks.length, done }) : t("No tasks")))
      .child(h_flex().gap(16).pt(4)
        .when(working > 0, (el) => el.child(statePoint("working", { text: t("{n} working", { n: working }) })))
        .when(order > 0, (el) => el.child(statePoint("blocked", { text: t("{n} waiting", { n: order }) }))))));
  }

  projectSection(data, everything, pending, now) {
    const el = section("overview-projects", t("Projects"), null, null, { withoutCard: true });
    const state = listState();
    if (state === "loading" || data.state === "loading") return el.child(skeleton());
    if (state === "unavailable") el.child(message(t("Couldn't read open projects"), t("Can't reach herdr-core. Restart Herdr."), { error: true }));
    const list = this.shown();
    if (!list.length) return el.child(glassNote(quotaNote(t("No projects to show."))));
    return el.child(h_flex().flex_wrap().items_stretch().gap(12).children(list.map((p) => this.projectBox(p, data, everything, pending, now))));
  }

  render() {
    const colors = color();
    const root = v_flex().id("overview").size_full().min_w_0().overflow_y_scrollbar().p(pagePadding())
      .text_size(14).line_height("20px").text_color(colors.foreground)
      .on_size_change(({ width }, cx) => {
        const next = Math.round(width / settings().zoom);
        if (next === this.width) return;
        this.width = next;
        cx.notify();
      });
    if (listState() === "ready" && !projects().length && !selectedProject()) {
      return root.child(message(t("No projects yet"), t("Add a project to start."), {
        action: button("overview-new-project", t("Add new project"), () => openNewProject(), { primary: true }),
      }));
    }
    const now = Date.now();
    // Keep the last view visible while the board refreshes on return.
    let data = this.access.read();
    const selection = this.shown().map((p) => p.path).join("\n");
    if (data.state !== "loading") this.lastData = { selection, data };
    else if (this.lastData?.selection === selection) data = this.lastData.data;
    const selected = selectedProject();
    this.everything = allLocalAgents();
    const agentList = selected ? this.everything.filter((a) => selected.spaceList.includes(a.space)) : this.everything;
    this.asking = new Set(data.tasks.filter((k) => k.task.question).map((k) => k.task.question.agent ?? k.task.writerAgent));
    this.rendered.clear();
    const pending = pendingItems(data.tasks, this.shown(), selected);
    const innerWidth = (this.width || 800) - 2 * pagePadding();
    const wide = this.width > 0 && innerWidth >= WIDE;
    const leftWidth = Math.max(320, innerWidth - (wide ? METRICS.edge + RIGHT : 0));
    const left = v_flex().min_w_0().gap(24)
      .child(this.pendingSection(data, pending, now))
      // Subtract the card padding and border from the flow width.
      .child(glassSection(this.agentSection(data, agentList, leftWidth - (glassEnabled() ? 34 : 0))))
      .child(this.projectSection(data, this.everything, pending, now));
    const right = v_flex().flex_none().gap(24)
      .child(glassSection(v_flex().gap(12).child(quotaHeading("overview", t("Usage"))).child(quotaContent(now, true))))
      .child(glassSection(this.distribution(data)));
    // Size the left column explicitly so minimum-content sizing does not stretch the cards.
    return root.child((wide ? h_flex().items_start() : v_flex()).flex_none().w_full().gap(wide ? METRICS.edge : 24)
      .child(wide ? left.flex_none().w(leftWidth) : left.w_full())
      .child(wide ? right.w(RIGHT) : right.w_full()));
  }
}
