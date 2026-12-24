// Use a custom tab strip to avoid duplicate window controls on Windows and Linux.
import { t } from "../core/language.js";
import { div } from "gpui-kit";
import { h_flex, Button, ScrollHandle } from "gpui-base";
import { panes, run } from "herdr";
import { color } from "../shared/theme.js";
import { agentLabel, toolSquare, icon, glassEnabled, glassCard, glassRow, pill, radius } from "../shared/components.js";
import { pathKey, selectedProject, localSpaces, openAgentMenu } from "../shared/project.js";
import { requestClose } from "../shared/close.js";
import { paneButtons } from "./pane.js";
import { programTool } from "../core/summary.js";
import { readRemoteTerminal } from "./watcher.js";

export default class Tabs {
  init() { this.scroll = ScrollHandle.new(); }

  button(id, name, click) {
    const colors = color();
    return Button.new(id).accessibility_label(name)
      .flex().flex_none().items_center().justify_center().size(28).rounded(pill(28)).cursor_pointer()
      .border_1().border_color("#00000000").text_color(colors.muted)
      .hover((s) => s.bg(colors.hover).text_color(colors.foreground)).focus((s) => s.border_color(colors.focusStroke))
      .on_click(click);
  }

  // Show the active remote space, or the spaces for the selected local project or folder.
  tabs(selected, remote) {
    if (remote) return remote.space?.tabs ?? [];
    const local = localSpaces();
    const active = local.find((s) => s.active);
    const key = (s) => (s.folder ? pathKey(s.folder) : s.id);
    return local.filter((s) => (selected ? selected.spaceList.includes(s.id) : active && key(s) === key(active)))
      // Highlight only the active tab in the displayed space.
      .flatMap((space) => space.tabs.map((s) => ({ ...s, active: space.active && s.active })));
  }

  tab(s, inner) {
    const colors = color();
    const name = inner?.program?.agent
      ? agentLabel({ address: inner.terminal, pane_name: inner.name, title: inner.title, program: inner.program })
      : s.named ? s.name : inner?.name || inner?.program?.name || s.name;
    const closeVisible = s.active || this.onTop === s.id;
    const row = h_flex().id(`tab-row-${s.id}`).relative().flex_none().items_center().h(36).rounded(radius("button"))
      .when(s.active, (el) => el.bg(colors.selected));
    // Draw the active tab as a pill.
    return glassRow(row, s.active, radius("button")).hover((h) => h.bg(s.active ? colors.selected : colors.hover))
      .on_hover((above, cx) => {
        const id = above ? s.id : this.onTop === s.id ? null : this.onTop;
        if (id === this.onTop) return;
        this.onTop = id;
        cx.notify();
      })
      .child(Button.new(`tab-${s.id}`)
        .flex().flex_none().items_center().gap(8).h(36).pl(s.active ? 11 : closeVisible ? 6 : 11).pr(s.active ? 18 : closeVisible ? 16 : 11).rounded(radius("button")).cursor_pointer()
        .border_1().border_color("#00000000").text_size(14)
        .text_color(s.active ? colors.foreground : colors.muted)
        .when(s.active, (el) => el.font_medium()).selected(s.active)
        .hover((h) => h.text_color(colors.foreground)).focus((h) => h.border_color(colors.focusStroke))
        // Double-click to rename through Herdr.
        .on_click((e) => (e.click_count === 2 ? run("tab.rename", { id: s.id }) : run("tab.select", { id: s.id })))
        .child(toolSquare(programTool(inner?.program)))
        .child(div().max_w(176).truncate().child(name)))
      // Hidden controls must have no pointer target.
      .when(closeVisible, (el) => el.child(this.button(`tab-close-${s.id}`, t("Close tab {name}", { name }), () => requestClose({ tab: s.id }))
        // Fit the close button in the right inset and shift the hovered tab label 5 px left.
        .absolute().right(0).top(8).w(12).h(20).rounded(radius("chip")).text_size(10)
        .focus((h) => h.text_color(colors.foreground).border_color(colors.focusStroke))
        .child("✕")));
  }

  render() {
    const colors = color();
    const paneList = panes();
    const selected = selectedProject();
    const remote = readRemoteTerminal(selected);
    const items = [];
    let activePane = null;
    let active = -1;
    let activeTab = null;
    for (const s of this.tabs(selected, remote)) {
      const list = paneList.filter((p) => p.tab === s.id);
      if (s.active) {
        active = items.length;
        activeTab = s.id;
        if (s.panes === 1 || s.zoomed) activePane = list.find((p) => p.zoomed) ?? list[0];
      }
      items.push(this.tab(s, list.find((p) => p.program?.agent) ?? list[0]));
    }
    const slot = `${activeTab}:${active}`;
    if (slot !== this.slot) {
      this.slot = slot;
      this.active = active;
      if (active >= 0) this.scroll.scroll_to_item(active);
    }

    const reviews = h_flex().flex_none().items_center().gap(4).pl(8)
      .when(Boolean(activePane), (el) => el.children(paneButtons(activePane)))
      .when(!remote || Boolean(remote.space), (el) => el.child(
        this.button("tab-new", remote ? t("Open terminal on remote machine") : t("New tab"),
          () => remote ? run("tab.new", { space: remote.space.id }) : openAgentMenu())
          .child(icon("plus").text_color(colors.muted))));
    const remoteEmpty = remote?.state === "loading" ? t("Connecting to remote machine…")
      : remote?.state === "unavailable" ? t("No connection to {machine}.", { machine: remote.machine })
        : remote && !items.length ? t("No open terminals on this machine.") : null;
    const strip = h_flex().size_full().min_w_0().items_center().px(12)
      .bg(colors.surface).border_b_1().border_color(colors.border);
    const full = glassCard(strip, { kind: "panel" })
      .child(div().w(0).flex_grow_1().min_w_0().h_full().overflow_hidden()
        .child(h_flex().id("tab-strip").size_full().items_center().gap(4)
          .overflow_x_scrollbar().track_scroll(this.scroll)
          .on_size_change((_size, cx) => {
            if (this.active < 0) return;
            this.scroll.scroll_to_item(this.active);
            cx.notify();
          })
          .children(items)
          .when(Boolean(remoteEmpty), (el) => el.child(div().truncate().text_size(13).text_color(colors.muted).child(remoteEmpty)))))
      .child(reviews);
    // The tab strip floats in glass mode while the terminal stays solid.
    return glassEnabled() ? div().size_full().py(4).child(full) : full;
  }
}
