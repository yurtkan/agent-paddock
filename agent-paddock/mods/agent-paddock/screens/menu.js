import { t } from "../core/language.js";
import { exists } from "fs/promises";
import { div } from "gpui-kit";
import { v_flex, Button } from "gpui-base";
import { appHome, checking, notify, setShared, settings, shared, window } from "herdr";
import { color, METRICS, THEME, THEME_IMAGE_ERROR } from "../shared/theme.js";
import { glassEnabled, glassRow, glassSurface, pill, icon, radius, withoutDrag } from "../shared/components.js";
import { SCREENS, activeScreen, goToScreen, listState, projects, selectedProject, applyTheme, selectTheme, themeSelection, isNarrow, THEME_REQUEST } from "../shared/project.js";
import { activeMachine, machineLabel, machineIcon, MACHINE_BUTTON_HEIGHT, MENU_FOOTER, MENU_FOOTER_MARGIN } from "../shared/settings.js";
import { isSelectionValid } from "../core/themes.js";
import { BoardAccess } from "../shared/board.js";
import { pendingItems } from "../shared/notifications.js";

export default class Menu {
  constructor(view) { this.view = view; }
  init(cx) {
    this.focusHandle = SCREENS.map(() => cx.focus_handle());
    // Include board questions in the badge count.
    this.access = new BoardAccess(() => listState() === "loading" ? null : projects().map((p) => p.path),
      () => window()?.visible !== false);
    this.bottomFocus = MENU_FOOTER.map(() => cx.focus_handle());
    if (checking()) return;
    // Restore the selected theme at startup when the installer refreshed the layout.
    this.themeRequest = shared(THEME_REQUEST);
    const writeTheme = (cx) => cx.spawn(async () => {
      await this.checkImage();
      await applyTheme();
    });
    cx.timer.after(0, (cx) => { if (isSelectionValid(shared(THEME))) writeTheme(cx); });
    cx.timer.every(250, (cx) => {
      if (shared(THEME_REQUEST) === this.themeRequest) return;
      this.themeRequest = shared(THEME_REQUEST);
      writeTheme(cx);
    });
    cx.timer.after(0, (cx) => this.access.sync(cx));
    cx.timer.every(500, (cx) => this.access.sync(cx));
  }

  // If the selected image was removed, fall back to Scenery and notify the user.
  async checkImage() {
    const { surface, image } = themeSelection();
    if (surface !== "image" || !image || await exists(`${appHome()}/${image}`)) return;
    const phrase = t("The selected image wasn't found, switched back to Scenery.");
    setShared(THEME_IMAGE_ERROR, phrase);
    notify({ title: t("Background changed"), body: phrase, level: "warning" });
    selectTheme({ surface: "scenery" });
  }

  close() { this.access.close(); }

  focusElement() { this.focusHandle[Math.max(0, SCREENS.findIndex(([k]) => k === activeScreen()))].focus(); }

  key(e, cx) {
    const n = SCREENS.length;
    let i = this.focusHandle.findIndex((h) => h.is_focused());
    if (i < 0) i = SCREENS.findIndex(([k]) => k === activeScreen());
    if (e.key === "down") i = (i + 1) % n;
    else if (e.key === "up") i = (i + n - 1) % n;
    else if (e.key === "home") i = 0;
    else if (e.key === "end") i = n - 1;
    else return;
    cx.stop_propagation();
    this.focusHandle[i].focus();
    goToScreen(SCREENS[i][0]);
    cx.notify();
  }

  // Navigate the bottom group separately.
  altKey(e, cx) {
    const n = MENU_FOOTER.length;
    let i = Math.max(0, this.bottomFocus.findIndex((h) => h.is_focused()));
    if (e.key === "down") i = (i + 1) % n;
    else if (e.key === "up") i = (i + n - 1) % n;
    else if (e.key === "home") i = 0;
    else if (e.key === "end") i = n - 1;
    else return;
    cx.stop_propagation();
    this.bottomFocus[i].focus();
    cx.notify();
  }

  childGroup(fits) {
    const colors = color();
    const narrow = isNarrow();
    const machine = activeMachine();
    const rows = MENU_FOOTER.map(([identity, name, iconName, open], i) => {
      const machineButton = identity === "machines";
      const text = machineButton ? machineLabel(machine) : t(name);
      return glassRow(withoutDrag(Button.new(`menu-${identity}`))
        .track_focus(this.bottomFocus[i])
        .tab_index(SCREENS.length + i + 1)
        .accessibility_label(machineButton ? t("Machines, {name}", { name: text }) : t(name))
        .when(narrow, (el) => el.tooltip(text).justify_center())
        .flex().flex_none().items_center().gap(8).h(MACHINE_BUTTON_HEIGHT).px(narrow ? 0 : 8).rounded(radius("row")).cursor_pointer()
        .border_1().border_color(machineButton ? colors.border : "#00000000")
        .when(machineButton, (el) => el.bg(colors.surface))
        .text_size(13).text_color(colors.muted)
        .hover((s) => s.text_color(colors.foreground).bg(colors.hover))
        .focus((s) => s.border_color(colors.focusStroke))
        .on_click((_e, cx) => open(cx))
        .child(icon(machineButton ? machineIcon(machine) : iconName, 16).text_color(colors.muted))
        .when(!narrow, (el) => el.child(div().flex_1().min_w_0().truncate().child(text)))
        .when(!narrow && machineButton, (el) => el.child(icon("up", 14))));
    });
    return v_flex().id("menu-alt").min_h(MACHINE_BUTTON_HEIGHT).gap(4)
      .on_key_down((e, cx) => this.altKey(e, cx))
      .child(v_flex().id("menu-bottom-scroll").gap(4).min_h(0)
        .when(!fits, (el) => el.flex_shrink(1).overflow_y_scrollbar())
        .child(div().flex_none().h(1).mb(4).bg(colors.border))
        .children(rows.slice(0, -1)))
      .child(rows.at(-1));
  }

  render() {
    const colors = color();
    const active = activeScreen();
    const pending = pendingItems(this.access.read().tasks, projects(), selectedProject()).length;
    // Leave room below the overlapping macOS window buttons.
    const top = window()?.platform === "macos" ? 56 : 20;
    const narrow = isNarrow();
    // Rows and internal gaps use 421 px below the top margin.
    const fits = globalThis.window.viewport_size().height / (settings().zoom ?? 1) >= top + 421;
    const glass = glassEnabled();
    // Inset the panel from the edge, with 8 px padding or 4 px when narrow.
    const margin = METRICS.edge;
    const inner = narrow ? 4 : 8;
    return v_flex().id("menu").size_full().pt(top).pl(margin + inner).pr(inner).pb(MENU_FOOTER_MARGIN).gap(4).text_size(14).line_height("20px")
      .on_key_down((e, cx) => this.key(e, cx))
      // Keep the background below the rows and out of layout.
      .when(glass, (el) => el.child(glassSurface(div().absolute().top(margin).bottom(margin).left(margin).right(0))))
      .children(SCREENS.map(([identity, name, iconName], i) =>
        glassRow(withoutDrag(Button.new(`menu-${identity}`))
          .track_focus(this.focusHandle[i])
          .tab_index(i + 1)
          .accessibility_label(identity === "overview" && pending ? t("{name}, {n} waiting", { name: t(name), n: pending }) : t(name))
          .flex().items_center().gap(12).flex_none().h(40).px(narrow ? 0 : 8).rounded(radius("row")).relative().when(narrow, (el) => el.tooltip(t(name)).justify_center()).cursor_pointer()
          .border_1().border_color("#00000000")
          .text_color(identity === active ? colors.foreground : colors.muted)
          .when(identity === active, (el) => el.bg(colors.glassSelected).font_medium())
          .hover((s) => s.text_color(colors.foreground).bg(identity === active ? colors.glassSelected : colors.hover))
          .focus((s) => s.border_color(colors.focusStroke))
          .on_click(() => goToScreen(identity))
          .child(icon(iconName, 18).text_color(identity === active ? colors.foreground : colors.muted))
          .when(!narrow, (el) => el.child(div().flex_1().child(t(name))))
          .when(identity === "overview" && pending > 0, (el) => el.child(
            div().when(narrow, (b) => b.absolute().top(0).right(0)).min_w(20).h(20).px(4).flex().items_center().justify_center().rounded(pill(20))
              .bg(colors.blocked).text_color(colors.badge).text_size(12).font_semibold().child(String(pending)))), identity === active)))
      // Pin the bottom group when it fits. Scroll only in short windows.
      .child(div().flex_1().min_h(8))
      .child(this.childGroup(fits));
  }
}
