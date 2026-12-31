// Show the terminal's empty state and the active agent's question strip.
import { t } from "../core/language.js";
import { div } from "gpui-kit";
import { h_flex, v_flex, Input, InputState } from "gpui-base";
import { checking, focused, notify, panes, run, settings, window } from "herdr";
import { terminalQuestion } from "../core/terminal-question.js";
import { color } from "../shared/theme.js";
import { button, message, skeleton, glassEnabled, glassArea, glassCard, radius } from "../shared/components.js";
import {
  activeScreen, isInStack, projects, selectedProject, localSpaces, listState, openProject, newIdentity, openProjectMenu, openNewProject, openAgentMenu,
} from "../shared/project.js";
import { BoardAccess } from "../shared/board.js";
import { replyQuestion } from "../shared/reply.js";
import { readRemoteTerminal } from "./watcher.js";

const STRIP = "terminal-question";
const visible = () => window()?.visible !== false && activeScreen() === "terminal";

class TerminalQuestion {
  init() {
    this.access = new BoardAccess(() => {
      const space = localSpaces().find((s) => s.active);
      const selected = selectedProject();
      if (!space || (selected && !selected.spaceList.includes(space.id))) return [];
      const project = selected ?? projects().find((p) => p.spaceList.includes(space.id));
      return project ? [project.path] : [];
    }, visible);
    this.reply = InputState.new({ placeholder: t("Write another reply") });
    this.reply.on("submit", (_e, cx) => this.send(cx, this.record, this.reply.value()));
    this.busy = new Set();
  }

  close() { this.access.close(); }

  question() {
    const tab = localSpaces().find((s) => s.active)?.tabs.find((ta) => ta.active);
    if (!tab || isInStack("terminal-body") !== "main") return null;
    const { pane, record } = terminalQuestion({
      panes: panes(), tab: tab.id, focusHandle: focused(), lastPane: this.lastPane,
      tasks: this.access.read().tasks,
    });
    this.lastPane = pane;
    return record;
  }

  identity(record) {
    if (!record) return null;
    const { path, task } = record;
    return JSON.stringify([path, task.number, task.question.time, task.question.text, task.question.agent ?? task.writerAgent]);
  }

  heightValue(contentHeight) {
    if (contentHeight === this.contentHeight || checking() || !visible()) return;
    run("layout.resize", { id: STRIP, px: contentHeight });
    this.contentHeight = contentHeight;
  }

  send(cx, record, text) {
    text = text.trim();
    const id = this.identity(record);
    if (!text || !id || this.draft !== id || !visible() || id !== this.identity(this.question()) || this.busy.has(id)) return;
    const { path, task } = record;
    const expected = task.question.agent ?? task.writerAgent;
    this.busy.add(id);
    this.error = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await replyQuestion(cx, this.access, path, task, text, expected);
        if (this.identity(this.record) === id) this.reply.set_value("");
      } catch (e) {
        this.error = { id, text: String(e?.message ?? e) };
      } finally {
        this.busy.delete(id);
        cx.notify();
      }
    });
  }

  render(cx) {
    this.access.sync(cx);
    const record = this.question();
    const id = this.identity(record);
    const previous = this.identity(this.record);
    if (id !== previous || this.draft === undefined) {
      this.record = record;
      cx.spawn(async (cx) => {
        await cx.sleep(0);
        if (id !== this.identity(this.record)) return;
        this.reply.set_value("");
        this.draft = id;
        cx.notify();
      });
    }
    if (!record && this.contentHeight !== 1 && !checking() && visible()) {
      cx.spawn(async (cx) => {
        await cx.sleep(0);
        if (!this.record) this.heightValue(1);
      });
    }
    if (!record || this.draft !== id) return div().size_full().bg(color().terminal);
    const colors = color();
    const { question } = record.task;
    const closed = this.busy.has(id);
    return glassCard(v_flex().id(STRIP).size_full().min_h(0).bg(colors.blockbg).overflow_y_scrollbar(), { warning: true })
      .child(v_flex().flex_none().gap(12).px(16).py(16).when(!glassEnabled(), (el) => el.border_t_1().border_color(colors.blockLine))
        .on_size_change(({ height }, cx) => {
          const contentHeight = Math.min(200, Math.ceil(height / settings().zoom));
          cx.spawn(async (cx) => {
            await cx.sleep(0);
            if (id === this.identity(this.record)) this.heightValue(contentHeight);
          });
        })
        .child(div().text_size(14).font_semibold().text_color(colors.foreground).child(question.text))
        .child(h_flex().flex_wrap().gap(8)
          .children(question.options.map((s, i) => button(`terminal-reply-${i}`, div().min_w_0().child(s),
            (cx) => this.send(cx, record, s), { primary: i === 0, closed })
            .h_auto().min_h(36).max_w_full().py(8).accessibility_label(s)))
          .child(h_flex().flex_1().flex_basis(180).min_w(180).items_center().gap(8)
            .child(glassArea(h_flex().flex_1().min_w_0().h(36).px(12).items_center().rounded(radius("space"))
              .border_1().border_color(colors.border).bg(colors.raised))
              .child(Input.new(this.reply).flex_1().min_w_0().accessibility_label(t("Reply to the agent"))))
            .child(button("terminal-reply-send", t("Send"), (cx) => this.send(cx, record, this.reply.value()), { closed }))))
        .when(this.error?.id === id, (el) => el.child(div().text_size(13).text_color(colors.blocked).child(this.error.text))));
  }
}

export default class TerminalEmpty {
  constructor(_view, props) {
    this.strip = props.question ? new TerminalQuestion() : null;
  }

  init() { this.strip?.init(); }
  close() { this.strip?.close(); }

  openTerminal(cx, path) {
    if (this.isOpening) return;
    this.isOpening = true;
    cx.spawn(async (cx) => {
      try {
        await openProject(cx, path, newIdentity());
      } catch (e) {
        notify({ title: t("Couldn't open the terminal"), body: t("{path}: {error} Check that the folder still exists.", { path, error: e?.message ?? e }), level: "error" });
      }
      this.isOpening = false;
      cx.notify();
    });
  }

  content() {
    const selected = selectedProject();
    const remote = readRemoteTerminal(selected);
    if (remote?.state === "loading") return message(t("Connecting to remote machine"), t("The terminal appears here when {machine} is ready.", { machine: remote.machine }));
    if (remote?.state === "unavailable") {
      return message(t("Can't reach the remote machine"), t("Check the connection to {machine} in the Machines menu.", { machine: remote.machine }), { error: true });
    }
    if (remote && !remote.space) return message(t("No open space on this machine"), t("Open a terminal on {machine}.", { machine: remote.machine }));
    const state = listState();
    if (state === "loading") return skeleton();
    if (state === "unavailable") return message(t("Couldn't read open terminals"), t("Can't reach herdr-core. Restart Herdr."), { error: true });
    // Wait for the project's space to become active.
    if (selected?.spaceList.length) return skeleton();
    if (selected) return message(t("No open terminal in this project"), t("Open a terminal or start an agent in {name}.", { name: selected.name }), {
      action: h_flex().gap(8)
        .child(button("empty-terminal", t("action|Open terminal"), (cx) => this.openTerminal(cx, selected.path), { primary: true }))
        .child(button("empty-agent", t("Start agent"), () => openAgentMenu())),
    });
    if (localSpaces().length) return message(t("Remote terminal not shown"), t("Pick a terminal on this computer from Open agents or the project menu."));
    const var_ = projects().length > 0;
    return message(t("No open terminals"), var_ ? t("Select a project to open a terminal.") : t("Add a project to start."), {
      action: var_
        ? button("empty-select", t("Select project"), () => openProjectMenu(), { primary: true })
        : button("empty-new", t("Add new project"), () => openNewProject(), { primary: true }),
    });
  }

  render(cx) {
    return this.strip ? this.strip.render(cx) : div().size_full().p(16).bg(color().terminal).child(this.content());
  }
}
