import { t } from "../core/language.js";
import { div } from "gpui-kit";
import { Button, v_flex, ScrollHandle } from "gpui-base";
import { checking, closeOverlay, notify, run } from "herdr";
import { activeMachine, machineLabel, selectMachine, machineIcon, MACHINE_ROW_HEIGHT } from "../shared/settings.js";
import { glassWindow, glassRow, icon, radius } from "../shared/components.js";
import { color } from "../shared/theme.js";

export default class MachineMenu {
  constructor(_view, props) { this.p = props; }

  init(cx) {
    this.focusHandle = cx.focus_handle();
    this.scroll = ScrollHandle.new();
    this.selected = Math.max(0, this.p.names.indexOf(activeMachine()));
    if (!checking()) {
      this.focusHandle.focus();
      cx.timer.after(0, (cx) => {
        this.focusHandle.focus();
        this.scroll.scroll_to_item(this.selected);
        cx.notify();
      });
    }
  }

  select(action) {
    closeOverlay(this.p.overlay);
    try {
      action();
    } catch (e) {
      notify({ title: t("Machine action failed"), body: String(e?.message ?? e), level: "error" });
    }
  }

  key(e, cx, rows) {
    if (e.key === "escape") {
      cx.stop_propagation();
      closeOverlay(this.p.overlay);
      return;
    }
    if (e.key === "enter") {
      cx.stop_propagation();
      this.select(rows[this.selected].action);
      return;
    }
    if (e.key !== "up" && e.key !== "down") return;
    cx.stop_propagation();
    const n = rows.length;
    this.selected = (this.selected + (e.key === "down" ? 1 : n - 1)) % n;
    this.scroll.scroll_to_item(this.selected);
    cx.notify();
  }

  render() {
    const colors = color();
    const active = activeMachine();
    const rows = [
      ...this.p.names.map((name) => ({
        name: machineLabel(name), icon: machineIcon(name), active: name === active, action: () => selectMachine(name),
      })),
      { name: t("Add machine"), icon: "plus", action: () => run("mod.open", { name: "machine-add" }) },
      { name: t("Manage machines"), icon: "gear", action: () => run("app.settings", { section: "machines" }) },
    ];
    return glassWindow(v_flex().id("machine-menu").track_focus(this.focusHandle).w_full().h(this.p.height).min_h(0).p(8).rounded(radius("panel"))
      .border_1().border_color(colors.border).bg(colors.popover).text_color(colors.foreground).text_size(13).line_height("20px")
      .on_key_down((e, cx) => this.key(e, cx, rows))
      .child(v_flex().id("machine-list").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.scroll)
        .children(rows.map(({ name, icon: iconName, active, action }, i) =>
          v_flex().flex_none()
            .when(i === this.p.names.length, (el) => el.child(div().mx(4).my(4).h(1).bg(colors.border)))
            .child(glassRow(Button.new(`machine-${i}`).accessibility_label(active ? t("{name}, selected", { name }) : name)
              .flex().flex_none().items_center().gap(8).h(MACHINE_ROW_HEIGHT).px(8).rounded(radius("row")).cursor_pointer()
              .border_1().border_color("#00000000")
              .selected(Boolean(active))
              .when(i === this.selected, (el) => el.bg(colors.selected))
              .hover((s) => s.bg(colors.hover)).focus((s) => s.border_color(colors.focusStroke))
              .on_click(() => this.select(action))
              .child(icon(iconName).text_color(colors.muted))
              .child(div().flex_1().min_w_0().truncate().child(name))
              .when(Boolean(active), (el) => el.child(icon("ok", 14).text_color(colors.accent))), i === this.selected))))
        .when(Boolean(this.p.error), (el) => el.child(div().px(8).text_color(colors.blocked).child(this.p.error)))));
  }
}
