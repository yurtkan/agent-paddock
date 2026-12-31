// Select a tab on the left. Changes save immediately.
import { t } from "../core/language.js";
import { div } from "gpui-kit";
import { v_flex, h_flex, Button } from "gpui-base";
import { checking, closeOverlay } from "herdr";
import { heading, glassWindow, button, glassRow, radius } from "../shared/components.js";
import { color } from "../shared/theme.js";
import { NotificationTab, OverviewTab, OfficeTab } from "./settings/basic.js";
import { UsageTab } from "./settings/usage.js";
import { ProjectsTab } from "./settings/projects.js";
import { ThemeSettings } from "./theme-settings.js";

// Each tab supplies a view with a draw method.
const TABS = [
  { identity: "overview", name: "General", view: OverviewTab },
  { identity: "view", name: "Appearance", view: ThemeSettings },
  { identity: "usage", name: "Usage", view: UsageTab },
  { identity: "notifications", name: "Notifications", view: NotificationTab },
  { identity: "office", name: "Office", view: OfficeTab },
  { identity: "projects", name: "Projects", view: ProjectsTab },
];

export default class PaddockSettings {
  constructor(_view, props) {
    this.p = props;
    this.selected = 0;
    this.views = new Map();
  }

  init(cx) {
    this.focusHandle = TABS.map(() => cx.focus_handle());
    for (const s of TABS) this.views.set(s.identity, new s.view(cx, this.p));
    if (!checking()) cx.timer.after(0, () => this.focusHandle[this.selected].focus());
  }

  select(i, cx) {
    this.selected = i;
    cx.notify();
  }

  key(e, cx) {
    const direction = e.key === "down" ? 1 : e.key === "up" ? -1 : 0;
    if (!direction) return;
    cx.stop_propagation();
    this.select((this.selected + direction + TABS.length) % TABS.length, cx);
    this.focusHandle[this.selected].focus();
  }

  render(cx) {
    const colors = color();
    const tab = TABS[this.selected];
    return glassWindow(v_flex().size_full().gap(12).p(16).bg(colors.popover).text_color(colors.foreground).text_size(14).line_height("20px")
      .child(heading(t("Paddock settings")))
      .child(h_flex().flex_1().min_h(0).items_start().gap(12)
        .child(v_flex().w(128).flex_none().h_full().gap(4)
          .on_key_down((e, cx) => this.key(e, cx))
          .children(TABS.map((s, i) => glassRow(Button.new(`settings-tab-${s.identity}`).track_focus(this.focusHandle[i])
            .accessibility_label(i === this.selected ? t("{name}, selected", { name: t(s.name) }) : t(s.name)).selected(i === this.selected)
            .flex().flex_none().items_center().justify_start().w_full().h(32).px(8).rounded(radius("row")).cursor_pointer()
            .border_1().border_color("#00000000")
            .when(i === this.selected, (el) => el.bg(colors.selected)), i === this.selected)
            .hover((s2) => s2.bg(i === this.selected ? colors.selected : colors.hover)).focus((s2) => s2.border_color(colors.focusStroke))
            .on_click((_e, cx) => this.select(i, cx))
            .child(t(s.name)))))
        // Give each tab its own scroll position.
        .child(v_flex().id(`paddock-settings-body-${tab.identity}`).flex_1().min_w_0().h_full().overflow_y_scrollbar().gap(12)
          .child(this.views.get(tab.identity).draw(cx))))
      .child(h_flex().flex_none().child(button("paddock-settings-close", t("Close"), () => closeOverlay(this.p.overlay)))));
  }
}
