// Confirm closure of a tab or pane with an active agent.
import { t } from "../core/language.js";
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { props, closeOverlay } from "herdr";
import { color } from "../shared/theme.js";
import { closeNow } from "../shared/close.js";
import { button, heading, glassWindow } from "../shared/components.js";

export default class Approval {
  render() {
    const colors = color();
    const p = props();
    return glassWindow(v_flex().id("approval").size_full().p(16).gap(16).bg(colors.popover).text_size(14))
      .child(heading(p.pane ? t("Close pane?") : t("Close tab?")))
      .child(div().flex_1().text_color(colors.muted).child(p.text))
      .child(h_flex().flex_none().justify_end().gap(8)
        .child(button("approval-cancel", t("Cancel"), () => closeOverlay(p.overlay)))
        .child(button("approval-close", t("Close"), () => {
          closeOverlay(p.overlay);
          closeNow(p);
        }, { primary: true })));
  }
}
