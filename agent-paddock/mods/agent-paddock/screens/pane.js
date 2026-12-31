// Herdr passes the pane and terminal to the pane header.
// Use this header to localize the close confirmation.
import { t } from "../core/language.js";
import { div, svg, image } from "gpui-kit";
import { h_flex, Button } from "gpui-base";
import { panes, run, home } from "herdr";
import { color } from "../shared/theme.js";
import { agentLabel, agentState, icon, statePoint, pill } from "../shared/components.js";
import { requestClose } from "../shared/close.js";

function compactFolder(cwd) {
  if (!cwd) return "";
  const homeFolder = home();
  return cwd === homeFolder ? "~" : cwd.startsWith(`${homeFolder}/`) || cwd.startsWith(`${homeFolder}\\`) ? `~${cwd.slice(homeFolder.length)}` : cwd;
}

function button(pane, iconName, name, click) {
  const colors = color();
  return Button.new(`pane-${iconName}-${pane}`).accessibility_label(name)
    .flex().flex_none().items_center().justify_center().size(24).rounded(pill(24, 4)).cursor_pointer()
    .border_1().border_color("#00000000")
    .hover((s) => s.bg(colors.hover)).focus((s) => s.border_color(colors.focusStroke))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      click();
    })
    .child(icon(iconName, 14).text_color(colors.muted));
}

export function paneButtons(p) {
  const pane = p.pane;
  return [
    button(pane, "split-right", t("Split right"), () => run("pane.split", { direction: "right", pane })),
    button(pane, "split-down", t("Split down"), () => run("pane.split", { direction: "down", pane })),
    button(pane, p.zoomed ? "unzoom" : "zoom", p.zoomed ? t("Minimize") : t("Maximize"), () => run("pane.zoom", { pane })),
    button(pane, "close", t("Close pane"), () => requestClose({ tab: p.tab, pane })),
  ];
}

export default class Pane {
  constructor(view, props) { this.pane = props.pane; }

  render() {
    const colors = color();
    const p = panes().find((x) => x.pane === this.pane);
    if (!p) return div();
    const pane = p.pane;
    const name = p.program?.agent
      ? agentLabel({ address: p.terminal, pane_name: p.name, title: p.title, program: p.program })
      : p.name || (p.program?.shell && p.program.name) || p.title || p.program?.name || "Terminal";
    const picture = !p.program?.icon ? null
      : p.program.tint ? svg(p.program.icon).size(14).flex_none().text_color(colors.muted) : image(p.program.icon).w(14).h(14).flex_none();
    return h_flex().id(`pane-${pane}`).size_full().px(8).gap(8).items_center()
      .bg(colors.surface).border_b(1).border_color(colors.border).text_size(12)
      .on_click(() => run("pane.focus", { pane }))
      .when(Boolean(picture), (el) => el.child(picture))
      .child(div().flex_none().truncate().max_w(240).font_medium().text_color(colors.foreground).child(name))
      .child(div().flex_1().min_w_0().truncate().text_color(colors.muted).child(compactFolder(p.cwd)))
      .when(Boolean(p.status), (el) => el.child(statePoint(agentState(p.terminal, p.status), { labeled: true })))
      .children(paneButtons(p));
  }
}
