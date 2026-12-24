// Show available projects in an overlay.
import { t } from "../core/language.js";
import { div } from "gpui-kit";
import { h_flex, v_flex, Button, ScrollHandle } from "gpui-base";
import { exec, props, closeOverlay, checking, window } from "herdr";
import { openSettings } from "../shared/settings.js";
import { color } from "../shared/theme.js";
import { glassCard, glassWindow, glassRow, pill, radius, icon, message, skeleton, button, statePoint } from "../shared/components.js";
import { projects, selectProject, selectedProject, listState, pathKey, closeProject, closeTarget, openNewProject } from "../shared/project.js";
import { BoardAccess } from "../shared/board.js";
import { allLocalAgents } from "../shared/reply.js";
import { pendingItems } from "../shared/notifications.js";

export default class ProjectMenu {
  constructor(view) { this.view = view; this.branches = {}; }

  init(cx) {
    this.scroll = ScrollHandle.new();
    // Track row focus by project path.
    this.focusHandle = new Map();
    this.setupHandles(cx);
    // Include board questions in the waiting count.
    this.access = new BoardAccess(() => listState() === "loading" ? null : projects().map((p) => p.path),
      () => window()?.visible !== false);
    if (checking()) return;
    cx.timer.after(0, (cx) => this.access.sync(cx));
    cx.timer.every(500, (cx) => this.access.sync(cx));
    const selected = selectedProject()?.path;
    this.first = selected ? pathKey(selected) : "all";
    // Read the branch from Git when a project has no open space.
    const missing = projects().filter((p) => !p.spaceList.length);
    cx.spawn(async (cx) => {
      await Promise.all(missing.map(async (p) => {
        try {
          const r = await exec("git", ["-C", p.path, "branch", "--show-current"]);
          if (r.code === 0) this.branches[p.path] = r.stdout.trim();
        } catch {} // Hide the branch when Git is unavailable.
      }));
      cx.notify();
    });
  }

  close() { this.access.close(); }

  // Keep rows in their rendered order.
  order() {
    if (listState() === "loading") return ["next"];
    return ["all", ...projects().map((p) => pathKey(p.path)), "next"];
  }

  // Create focus handles in init or a task, outside render.
  setupHandles(cx) {
    for (const k of this.order()) if (!this.focusHandle.has(k)) this.focusHandle.set(k, cx.focus_handle());
  }

  // Set up handles for newly arrived rows before the next draw.
  missingHandle(cx) {
    if (this.installing || this.order().every((k) => this.focusHandle.has(k))) return;
    this.installing = true;
    cx.spawn(async (cx) => {
      await cx.sleep(0);
      this.setupHandles(cx);
      this.installing = false;
      cx.notify();
    });
  }

  watch(el, key) {
    const h = this.focusHandle.get(key);
    return h ? el.track_focus(h) : el;
  }

  git(order, i) {
    this.focusHandle.get(order[i])?.focus();
    if (order[i] !== "next") this.scroll.scroll_to_item(i);
  }

  // Focus the selected row on first draw unless the user already moved focus.
  firstFocus(cx) {
    if (this.gotFocus || this.moved || checking()) return;
    if (!this.order().includes("all")) return;
    this.gotFocus = true;
    cx.spawn(async (cx) => {
      await cx.sleep(0);
      if (!this.moved) this.focusElement();
    });
  }

  focusElement() {
    const order = this.order();
    this.git(order, Math.max(0, order.indexOf(this.first)));
  }

  key(e, cx) {
    const order = this.order();
    const n = order.length;
    let i = order.findIndex((k) => this.focusHandle.get(k)?.is_focused());
    // Use digits alone because Alt+digit types symbols on Turkish keyboards.
    if (/^[1-9]$/.test(e.key) && e.keystroke === e.key) {
      const k = order[Number(e.key) - 1];
      if (!k || k === "next") return;
      cx.stop_propagation();
      return this.select(k === "all" ? null : projects().find((p) => pathKey(p.path) === k)?.path);
    }
    if ((e.key === "delete" || e.key === "backspace") && i >= 0) {
      const p = projects().find((p) => pathKey(p.path) === order[i]);
      if (!p) return;
      cx.stop_propagation();
      return this.requestClose(p, cx);
    }
    if (i < 0) i = Math.max(0, order.indexOf(this.first));
    if (e.key === "down") i = (i + 1) % n;
    else if (e.key === "up") i = (i + n - 1) % n;
    else if (e.key === "home") i = 0;
    else if (e.key === "end") i = n - 1;
    else return;
    cx.stop_propagation();
    this.moved = true;
    this.git(order, i);
    cx.notify();
  }

  select(path) {
    closeOverlay(props().overlay);
    selectProject(path);
  }

  next() {
    closeOverlay(props().overlay);
    openNewProject();
  }

  // Focus the new row or button once it is in the tree.
  focusItem(key, cx) {
    this.moved = true;
    cx.notify();
    cx.spawn(async (cx) => {
      await cx.sleep(0);
      this.git(this.order(), Math.max(0, this.order().indexOf(key)));
    });
  }

  // Confirm closure when the project has open terminals.
  requestClose(project, cx) {
    const target = closeTarget(project.path);
    if (!target.terminal) return this.closeProject(target, cx);
    this.approval = { k: pathKey(project.path), signature: target.signature, hasChanged: false };
    this.focusItem(this.approval.k, cx);
  }

  // Ask again if the targets changed after confirmation.
  approve(path, cx) {
    const target = closeTarget(path);
    if (target.terminal && target.signature !== this.approval?.signature) {
      this.approval = { k: pathKey(path), signature: target.signature, hasChanged: true };
      return this.focusItem(this.approval.k, cx);
    }
    this.closeProject(target, cx);
  }

  closeProject(target, cx) {
    const order = this.order();
    const next = order[order.indexOf(pathKey(target.path)) + 1];
    this.approval = null;
    closeProject(target);
    this.focusItem(next, cx);
  }

  approvalRow(cx, project) {
    const colors = color();
    const k = pathKey(project.path);
    const target = closeTarget(project.path);
    return glassCard(v_flex().flex_none().gap(8).p(12).rounded(radius("innerCard")).bg(colors.selected)
      .child(div().truncate().font_medium().text_color(colors.foreground).child(project.name))
      .child(div().text_size(13).text_color(colors.muted).child([
        this.approval.hasChanged ? t("The terminals changed.") : null,
        t({ one: "{n} terminal will close.", other: "{n} terminals will close." }, { n: target.terminal }),
        target.helper ? t({ one: "{n} helper agent will close too.", other: "{n} helper agents will close too." }, { n: target.helper }) : null,
        t("Files are not deleted."),
      ].filter(Boolean).join(" ")))
      .child(h_flex().gap(8)
        .child(button(`project-confirm-close-${k}`, t("Close"), (cx) => this.approve(project.path, cx), { primary: true }))
        .child(this.watch(button(`project-cancel-${k}`, t("Cancel"), (cx) => {
          this.approval = null;
          this.focusItem(k, cx);
        }), k))), { selected: true, kind: "innerCard" });
  }

  // Keep settings visible. Show Close on hover or focus.
  activeRow(k) { return this.above === k || Boolean(this.focusHandle.get(k)?.is_focused()); }

  projectRow(cx, project, row) {
    const colors = color();
    const k = pathKey(project.path);
    const visible = this.activeRow(k);
    const setting = Button.new(`project-settings-${k}`).accessibility_label(t("{name} project settings", { name: project.name })).tooltip(t("Project settings"))
      .flex().flex_none().items_center().justify_center().size(28).rounded(pill(28, 4)).cursor_pointer()
      .border_1().border_color("#00000000")
      .hover((s) => s.border_color(colors.muted)).focus((s) => s.border_color(colors.focusStroke))
      .on_click(() => {
        closeOverlay(props().overlay);
        openSettings(project.path);
      })
      .child(icon("gear").text_color(colors.muted));
    const close = Button.new(`project-close-${k}`).accessibility_label(t("Close project {name}", { name: project.name }))
      .flex().flex_none().items_center().justify_center().size(28).rounded(pill(28, 4)).cursor_pointer()
      .border_1().border_color(colors.border).bg(colors.selected).text_size(12).text_color(colors.foreground)
      .hover((s) => s.border_color(colors.muted))
      .on_click((_e, cx) => this.requestClose(project, cx))
      .child("✕");
    close.when(!visible, (el) => el.opacity(0)).focus((s) => s.opacity(1).border_color(colors.focusStroke));
    return div().id(`project-row-${k}`).relative().flex().flex_col().flex_none()
      .on_hover((above, cx) => {
        if (above) this.above = k;
        else if (this.above === k) this.above = null;
        cx.notify();
      })
      .child(row)
      .child(h_flex().absolute().top(10).right(8).gap(4).child(close).child(setting));
  }

  row(cx, key, selected, name, bottom, pending, digit, click) {
    const colors = color();
    // Reserve the rightmost 36 px for settings.
    const hidden = key !== "all" && this.activeRow(key);
    return glassRow(this.watch(Button.new(`project-${key}`), key)
      .flex().flex_none().items_center().gap(12).h(48).pl(8).pr(hidden ? 76 : 44).rounded(radius("row")).cursor_pointer()
      .border_1().border_color("#00000000")
      .when(selected, (el) => el.bg(colors.selected))
      .hover((s) => s.bg(colors.selected)).focus((s) => s.border_color(colors.focusStroke))
      .accessibility_label([name, bottom, pending ? t("{n} waiting", { n: pending }) : null].filter(Boolean).join(", "))
      .on_click(click)
      .child(v_flex().flex_1().min_w_0().line_height("20px")
        .child(div().truncate().font_medium().text_color(colors.foreground).child(name))
        .child(div().truncate().text_size(13).text_color(colors.muted).child(bottom)))
      .child(h_flex().flex_none().items_center().gap(12)
        // Move the count left when the close button appears.
        .when(pending > 0, (el) => el.child(statePoint("blocked", { text: String(pending) })))
        .when(!hidden, (el) => el.child(div().w(12).flex_none().text_right().text_size(12).font_family("JetBrains Mono")
          .text_color(colors.muted).child(digit <= 9 ? String(digit) : "")))), selected);
  }

  rows(cx) {
    const state = listState();
    if (state === "loading") return [skeleton()];
    const list = projects();
    const path = selectedProject()?.path;
    const selected = path ? pathKey(path) : null;
    const all = allLocalAgents();
    const pending = pendingItems(this.access.read().tasks, list);
    const number = (p) => pending.filter((b) => (b.kind === "question" ? b.path === p.path : p.spaceList.includes(b.agent.space))).length;
    const rows = [
      this.row(cx, "all", selected === null, t("All projects"), `${t({ one: "{n} project", other: "{n} projects" }, { n: list.length })}, ${t({ one: "{n} open agent", other: "{n} open agents" }, { n: all.length })}`, pending.length, 1, () => this.select(null)),
      ...list.map((p, i) => {
        if (this.approval?.k === pathKey(p.path)) return this.approvalRow(cx, p);
        const agentCount = all.filter((a) => p.spaceList.includes(a.space)).length;
        const branch = p.spaceList.length ? p.branch : this.branches[p.path];
        return this.projectRow(cx, p, this.row(cx, pathKey(p.path), pathKey(p.path) === selected, p.name,
          `${branch ? `${branch}, ` : ""}${t({ one: "{n} open agent", other: "{n} open agents" }, { n: agentCount })}`, number(p), i + 2, () => this.select(p.path)));
      }),
    ];
    if (state === "unavailable") rows.push(message(t("Couldn't read open projects"), t("Can't reach herdr-core. Restart Herdr."), { error: true, kind: "innerCard" }));
    else if (!list.length) rows.push(div().p(12).text_color(color().muted).child(t("No projects yet.")));
    return rows;
  }

  render(cx) {
    this.missingHandle(cx);
    this.firstFocus(cx);
    const colors = color();
    return glassWindow(v_flex().id("project-menu").size_full().p(8).bg(colors.popover).text_size(14).line_height("20px")
      .on_key_down((e, cx) => this.key(e, cx))
      .child(v_flex().id("project-list").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.scroll).children(this.rows(cx)))
      .child(div().flex_none().h(1).my(8).bg(colors.border))
      .child(glassRow(this.watch(Button.new("project-new"), "next")
        .flex().flex_none().items_center().justify_start().gap(12).h(44).px(8).rounded(radius("row")).cursor_pointer()
        .border_1().border_color("#00000000").font_medium().text_color(colors.accent)
        .hover((s) => s.bg(colors.selected)).focus((s) => s.border_color(colors.focusStroke))
        .on_click(() => this.next())
        .child(icon("plus", 18).text_color(colors.accent))
        .child(t("Add new project")))));
  }
}
