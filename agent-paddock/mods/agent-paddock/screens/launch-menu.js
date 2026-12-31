// Choose where to open a new agent. The built-in menu only targets the active space.
import { t } from "../core/language.js";
import { div, svg, image } from "gpui-kit";
import { v_flex, Button } from "gpui-base";
import { knownAgents, run, props, closeOverlay, checking } from "herdr";
import { agentArgv } from "../core/settings.js";
import { programTool } from "../core/summary.js";
import { settingsFile, readSettings, needsApproval, approveInstructions } from "../shared/settings.js";
import { color } from "../shared/theme.js";
import { icon, button, instructionsBox, glassRow, glassWindow, radius } from "../shared/components.js";
import { selectedProject, projectLabel, openProjectMenu, localSpaces } from "../shared/project.js";

// Prefer the selected project. All Projects uses the active space.
function target() {
  const local = localSpaces();
  const selected = selectedProject();
  if (selected) {
    const matching = local.filter((s) => selected.spaceList.includes(s.id));
    return { name: selected.name, path: selected.path, space: (matching.find((s) => s.active) ?? matching[0])?.id };
  }
  const active = local.find((s) => s.active);
  return active ? { name: active.folder ? projectLabel(active.folder) : active.name, path: active.folder, space: active.id } : null;
}

export default class LaunchMenu {
  init(cx) {
    this.agentList = null;
    // Create focus handles outside render.
    this.focusHandle = new Map([["terminal", cx.focus_handle()]]);
    if (checking()) return;
    cx.spawn(async (cx) => {
      try {
        const agentList = (await knownAgents()).filter((a) => a.installed);
        for (const a of agentList) this.focusHandle.set(a.key, cx.focus_handle());
        this.agentList = agentList;
      } catch {
        this.error = true;
      }
      cx.notify();
    });
    cx.spawn(async (cx) => {
      await cx.sleep(0);
      this.focusHandle.get("terminal")?.focus();
    });
  }

  launch(cx, agent) {
    const h = target();
    if (!h || this.busy) return;
    this.approval = null;
    this.busy = true;
    this.startError = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        let extra = {};
        if (agent) {
          const { settingsData } = h.path ? await readSettings(h.path) : { settingsData: {} };
          if (needsApproval(h.path, settingsData.instructions)) {
            this.approval = { path: h.path, agent, instructions: settingsData.instructions };
            return;
          }
          const tool = programTool(agent) ?? programTool({ key: agent.run?.[0] });
          const selection = [settingsData.writer, settingsData.reviewer].find((a) => a?.tool === tool && tool);
          extra = { argv: selection ? agentArgv(agent.run, tool, selection.model) : agent.run };
          if (settingsData.instructions) extra.task = settingsData.instructions;
        }
        if (h.path !== target()?.path || h.space !== target()?.space) throw new Error(t("The project selection changed. Try again."));
        if (h.space) run("tab.new", { space: h.space, ...extra });
        else run("space.new", { folder: h.path, machine: "", ...extra });
        closeOverlay(props().overlay);
      } catch (e) {
        this.startError = String(e?.message ?? e);
      } finally {
        this.busy = false;
        cx.notify();
      }
    });
  }

  key(e, cx) {
    if (e.key !== "up" && e.key !== "down") return;
    const order = [...this.focusHandle.values()];
    const i = order.findIndex((h) => h.is_focused());
    cx.stop_propagation();
    order[(i + (e.key === "down" ? 1 : order.length - 1)) % order.length]?.focus();
  }

  row(key, symbol, name, agent) {
    const colors = color();
    return glassRow(Button.new(`launch-${key}`).track_focus(this.focusHandle.get(key))
      .flex().flex_none().items_center().justify_start().gap(12).h(32).px(8).rounded(radius("row")).cursor_pointer()
      .border_1().border_color("#00000000").text_color(colors.foreground)
      .hover((s) => s.bg(colors.selected)).focus((s) => s.border_color(colors.focusStroke))
      .on_click((_e, cx) => this.launch(cx, agent))
      .child(symbol)
      .child(div().flex_1().truncate().child(name)));
  }

  render() {
    const colors = color();
    const h = target();
    const body = glassWindow(v_flex().id("launch-menu").size_full().p(8).gap(4).bg(colors.popover).text_size(14)
      .on_key_down((e, cx) => this.key(e, cx)));
    const not = (text) => div().px(8).py(4).text_size(13).text_color(colors.muted).child(text);
    if (!h) return body
      .child(not(t("No project to open in. Select a project first.")))
      .child(button("launch-select", t("Select project"), () => {
        closeOverlay(props().overlay);
        openProjectMenu();
      }, { primary: true }));
    if (this.approval) return body.child(instructionsBox(this.approval.instructions, settingsFile(this.approval.path), (cx) => {
      const { path, instructions, agent } = this.approval;
      if (path !== target()?.path) {
        this.approval = null;
        this.startError = t("The project selection changed. Try again.");
        return cx.notify();
      }
      approveInstructions(path, instructions);
      this.launch(cx, agent);
    }, (cx) => { this.approval = null; cx.notify(); }));
    return body
      .when(Boolean(this.startError), (el) => el.child(div().text_color(colors.blocked).child(this.startError)))
      .child(div().px(8).py(4).truncate().text_size(13).text_color(colors.muted).child(t("Project: {name}", { name: h.name })))
      .child(v_flex().id("launch-list").flex_1().min_h(0).overflow_y_scrollbar()
        .child(this.row("terminal", icon("term", 14).text_color(colors.foreground), "Terminal"))
        .children((this.agentList ?? []).map((a) => this.row(a.key,
          a.tint ? svg(a.icon).size(14).flex_none().text_color(colors.foreground) : image(a.icon).w(14).h(14).flex_none(), a.name, a)))
        .when(this.error, (el) => el.child(not(t("Couldn't check agents. Reopen the menu."))))
        .when(!this.error && !this.agentList, (el) => el.child(not(t("Checking installed agents…"))))
        .when(this.agentList?.length === 0, (el) => el.child(not(t("No installed agents found.")))));
  }
}
