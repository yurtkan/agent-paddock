import { t } from "../core/language.js";
import { randomUUID } from "crypto";
import { div } from "gpui-kit";
import { h_flex, Button } from "gpui-base";
import { run, window, checking, keys, setShared, shared } from "herdr";
import { color, METRICS } from "../shared/theme.js";
import { key, glassEnabled, glassLabel, glassGroup, button, pill, icon, radius, withoutDrag } from "../shared/components.js";
import { SCREENS, goToScreen, activeScreen, selectedProject, localAgents, openProjectMenu, isNarrow, menuWidth } from "../shared/project.js";
import { openSearch } from "../shared/git.js";
import { Notifications } from "../shared/notifications.js";
import { projectAgent } from "../shared/reply.js";
import { taskRequest } from "../core/interaction.js";
import Watcher from "./watcher.js";
import { isTerminalOpen } from "./tasks.js";

// Send task actions to the Tasks screen through shared state.
const requestTask = (name) => setShared("agent-paddock.taskRequest", taskRequest(name, selectedProject()?.path ?? null, randomUUID()));

export default class Top {
  // The header stays open and hosts background work.
  init(cx) {
    if (checking()) return;
    this.watcher = new Watcher();
    this.watcher.start(cx);
    this.notifications = new Notifications();
    cx.timer.every(500, (cx) => {
      this.notifications.tick(cx);
      this.writeAsking();
      this.applyNarrow(cx);
    });
  }

  // At 860 px and below, collapse the menu to icons and hide the terminal sidebar.
  applyNarrow(cx) {
    if (shared("layout") !== "agent-paddock" || window()?.visible === false) return;
    const narrow = isNarrow();
    if (narrow === this.narrow) return;
    this.narrow = narrow;
    run("layout.resize", { id: "sidebar", px: menuWidth() });
    run(narrow ? "layout.hide" : "layout.show", { id: "terminal-sidebar" });
    cx.notify();
  }

  // Publish the agent list for the sidebar, pane header and chips.
  writeAsking() {
    const { state, tasks } = this.notifications.access.read();
    if (state === "loading") return;
    const list = tasks.filter((k) => k.task.question)
      .map((k) => projectAgent(k.path, k.task.question.agent ?? k.task.writerAgent)?.address).filter(Boolean).sort();
    if (JSON.stringify(shared("agent-paddock.asking") ?? []) !== JSON.stringify(list)) setShared("agent-paddock.asking", list);
  }

  command(command) { if (command === "search") openSearch(); }

  close() { this.notifications?.close(); }

  windowButton(id, name, command, symbol) {
    const colors = color();
    return withoutDrag(Button.new(id)).accessibility_label(name)
      .flex().items_center().justify_center().w(36).h(32).rounded(pill(32)).cursor_pointer()
      .border_1().border_color("#00000000")
      .hover((s) => s.bg(colors.hover)).focus((s) => s.border_color(colors.focusStroke))
      .on_click(() => run(command))
      .child(symbol);
  }

  searchField(shortcut) {
    const colors = color();
    const glass = glassEnabled();
    return withoutDrag(Button.new("search")).accessibility_label(t("Search and go"))
      .flex().items_center().gap(8).w(isNarrow() ? 36 : 340).min_w_0().flex_shrink(1).h(METRICS.button).px(isNarrow() ? 8 : 12).rounded(radius("button"))
      .cursor_pointer().bg(glass ? "#00000040" : colors.glassButton).border_1().border_color(glass ? "#ffffff14" : colors.border).text_color(colors.muted)
      .hover((s) => s.border_color(colors.muted)).focus((s) => s.border_color(colors.focusStroke))
      .on_click(() => openSearch())
      .child(icon("find", 18).text_color(colors.muted))
      .when(!isNarrow(), (el) => el.child(div().flex_1().min_w_0().truncate().child(t("Search and go"))))
      .when(Boolean(shortcut) && !isNarrow(), (el) => el.child(div().flex_none().text_size(12).font_family("JetBrains Mono").child(shortcut)));
  }

  // Show Undo and the board/split toggle on Tasks.
  taskChecks(cx) {
    const colors = color();
    const split = isTerminalOpen();
    const undo = Boolean(shared("agent-paddock.canUndo"));
    return [
      button("undo", icon("undo", 18).text_color(colors.foreground), () => requestTask("undoLast"), { closed: !undo })
        .accessibility_label(t("Undo")).tooltip(t("Undo")),
      key("task-view", [["board", t("Board")], ["split", t("Split")]], split ? "split" : "board", (value, cx) => {
        run(value === "split" ? "layout.show" : "layout.hide", { id: "task-terminal" });
        cx.notify();
      }).flex_none(),
    ];
  }

  render(cx) {
    // Handle requests and space changes immediately.
    this.watcher?.draw(cx);
    const colors = color();
    const selected = selectedProject();
    const anotherPending = selected ? localAgents().filter((a) => a.status === "blocked" && !selected.spaceList.includes(a.space)).length : 0;
    const screen = SCREENS.find(([k]) => k === activeScreen()) ?? SCREENS[0];
    const tasks = screen[0] === "tasks";
    const announce = tasks ? shared("agent-paddock.announce") : null;
    const w = window();
    const expected = w?.platform === "macos" ? "cmd-k" : "ctrl-shift-k";
    const shortcut = keys().some((k) => k.keys === expected && k.action === "agent-paddock.search")
      ? (expected === "cmd-k" ? "⌘K" : "Ctrl+Shift+K") : "";
    const glass = glassEnabled();
    const picker = withoutDrag(Button.new("project-picker"))
      .flex().items_center().gap(8).h(METRICS.button).px(glass ? 16 : 12).rounded(radius("button")).cursor_pointer()
      .when(!glass, (el) => el.mr(4).flex_none())
      .when(glass, (el) => el.min_w_0())
      .bg(glass ? "#ffffff1a" : colors.glassButton).border_1().border_color(glass ? "#00000000" : colors.border).font_medium().text_color(colors.foreground)
      .hover((s) => s.border_color(colors.muted)).focus((s) => s.border_color(colors.focusStroke))
      .on_click(() => openProjectMenu())
      .child(div().max_w(glass && isNarrow() ? 120 : 240).min_w_0().truncate().child(selected?.name ?? t("All projects")))
      .when(anotherPending > 0, (el) => el.child(div().text_size(13).text_color(colors.blocked).child(t("{n} in other projects", { n: anotherPending }))))
      .child(icon("down").text_color(colors.muted));
    const name = div().min_w_0().truncate().text_size(20).line_height("28px").font_semibold()
      .text_color(colors.foreground).child(t(screen[1]));
    const not = announce ? div().id("announce").max_w(280).min_w_0().truncate().text_size(13)
      .text_color(announce.error ? colors.blocked : colors.done).tooltip(announce.text).child(announce.text) : null;
    const reviews = [
      this.searchField(shortcut),
      ...(tasks ? this.taskChecks(cx) : []),
      ...(tasks || screen[0] === "overview" ? [button("new-task",
        h_flex().items_center().gap(8).child(icon("plus", 18).text_color(colors.accent_foreground)).child(t("New task")),
        () => {
          requestTask("next");
          goToScreen("tasks");
        }, { primary: true }).accessibility_label(t("New task"))] : []),
    ];
    // Group glass controls into two pills, outside the window controls.
    const capsule = () => h_flex().h(48).px(6).items_center().gap(8).min_w_0().border_1();
    const bar = h_flex().size_full().items_center().gap(12).pl(METRICS.edge).pr(METRICS.edge).text_size(14).line_height("20px");
    if (glass) {
      bar.child(glassGroup(capsule().pl(16).gap(12).child(name).child(picker)))
        .child(h_flex().flex_1().min_w_0().when(Boolean(not), (el) => el.child(glassLabel(not))))
        .child(glassGroup(capsule().children(reviews)));
    } else {
      bar.child(picker).child(name.flex_1()).when(Boolean(not), (el) => el.child(not)).children(reviews);
    }
    return bar
      .when(Boolean(w?.buttons), (el) => el.child(h_flex().gap(4)
        .child(this.windowButton("minimize", t("Minimize"), "window.minimize", div().w(12).h(1).bg(colors.foreground)))
        .child(this.windowButton("maximize", w.maximized ? t("Restore") : t("Maximize"), "window.maximize", div().size(w.maximized ? 8 : 10).border_1().border_color(colors.foreground)))
        .child(this.windowButton("close", t("Close"), "window.close", div().text_size(14).text_color(colors.foreground).child("✕")))));
  }
}
