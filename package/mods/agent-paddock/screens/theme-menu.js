// Apply theme changes as they are selected.
import { t } from "../core/language.js";
import { v_flex } from "gpui-base";
import { checking } from "herdr";
import { heading, glassWindow } from "../shared/components.js";
import { color } from "../shared/theme.js";
import { ThemeSettings } from "./theme-settings.js";

export default class ThemeMenu {
  constructor(_view, props) { this.p = props; }

  init(cx) {
    this.setting = new ThemeSettings(cx);
    if (checking()) return;
    cx.timer.after(0, () => this.setting.focusElement());
  }

  render(cx) {
    const colors = color();
    return glassWindow(v_flex().w_full().h(this.p.height).p(12).gap(8).bg(colors.popover).text_color(colors.foreground).text_size(14).line_height("20px")
      .child(heading(t("Theme")))
      .child(v_flex().id("theme-body").flex_1().min_h(0).overflow_y_scrollbar()
        .child(this.setting.draw(cx, { reset: false })))
      .child(this.setting.resetButton()));
  }
}
