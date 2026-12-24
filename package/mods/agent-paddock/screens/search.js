import { t, tIn } from "../core/language.js";
import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, Button, ScrollHandle } from "gpui-base";
import { checking } from "herdr";
import { search } from "../core/speed.js";
import { BoardAccess } from "../shared/board.js";
import { SCREENS, goToScreen, listState, selectProject, projects, selectedProject, openNewProject } from "../shared/project.js";
import { openSettings, MENU_FOOTER } from "../shared/settings.js";
import { allLocalAgents } from "../shared/reply.js";
import { goToAgent, liveSearch, onSearchClosed, closeSearch, goToTask } from "../shared/git.js";
import { STATE_TITLE, color } from "../shared/theme.js";
import { agentLabel, agentState, glassWindow, glassArea, glassRow, pill, radius } from "../shared/components.js";

const STAGE_TITLE = { plan: "Plan", "in-progress": "In progress", review: "Review", waiting: "stage|Waiting for you", done: "Done" };

// Open a project result on the Tasks screen.
const openProject = (path) => {
  selectProject(path);
  goToScreen("tasks");
};

export default class Search {
  constructor(_view, props) { this.p = props; }

  init(cx) {
    this.selected = 0;
    this.input = InputState.new({ placeholder: t("Search projects, agents, tasks or screens") });
    this.scroll = ScrollHandle.new();
    this.focusHandle = cx.focus_handle();
    this.access = new BoardAccess(() => listState() === "loading" ? null : projects().map((p) => p.path), () => true);
    this.input.on("change", (_e, cx) => {
      this.selected = 0;
      this.scroll.scroll_to_item(0);
      cx.notify();
    });
    this.input.on("submit", (_e, cx) => {
      const list = this.results();
      this.activate(list[Math.min(this.selected, list.length - 1)], cx);
    });
    if (checking()) return;
    liveSearch(this.p.overlay);
    this.access.sync(cx);
    this.input.focus();
    cx.timer.after(0, () => this.input.focus());
    // Agent names may arrive after the initial results.
    cx.timer.every(500, (cx) => {
      liveSearch(this.p.overlay);
      cx.notify();
    });
  }

  close() {
    this.access.close();
    onSearchClosed(this.p.overlay);
  }

  results() {
    const projectList = projects();
    const selected = selectedProject();
    const projectNames = new Map(projectList.map((p) => [p.path, p.name]));
    const spaceProjects = new Map(projectList.flatMap((p) => p.spaceList.map((id) => [id, p])));
    const list = search([
      ...SCREENS.map(([screen, name]) => ({ name: t(name), bottom: t("Screen"), match: `${name} ${t(name)}`, activate: () => goToScreen(screen) })),
      { name: t("All projects"), bottom: t("Project"), activate: () => openProject(null) },
      ...projectList.map(({ path, name }) => ({ name, bottom: t("Project"), match: path, activate: () => openProject(path) })),
      ...allLocalAgents().map((a) => {
        const p = spaceProjects.get(a.space);
        const state = agentState(a.address, a.status);
        return {
          waiting: state === "blocked",
          name: agentLabel(a),
          bottom: t("Agent, {state}", { state: t(STATE_TITLE[state] ?? "Open") }), project: p?.name ?? a.space_name ?? "Terminal",
          match: `${a.program?.name ?? ""} ${a.address} ${p?.name ?? ""}`, activate: () => goToAgent(p?.path ?? null, a.address),
        };
      }),
      ...this.access.read().tasks.map(({ path, task }) => ({
        name: `T-${task.number} ${task.name}`,
        bottom: t("Task, {stage}", { stage: t(STAGE_TITLE[task.stage] ?? task.stage) }), waiting: task.stage === "waiting",
        project: projectNames.get(path) ?? path,
        match: `T${task.number} T ${task.number} ${projectNames.get(path) ?? path}`, activate: () => goToTask(path, task.number),
      })),
      // Close search before opening another overlay.
      { name: t("Add new project"), match: "Add new project", bottom: t("Action"), closeFirst: true, activate: () => openNewProject() },
      ...MENU_FOOTER.map(([id, name, , activate]) => ({ name: t(name), match: name, bottom: t("Action"), closeFirst: true, activate, deferred: id === "machines" })),
      // Show one row per project when All Projects is selected.
      ...(selected ? [selected] : projectList).map((p) => ({
        name: t("Project settings"), bottom: t("Action · {project}", { project: p.name }), match: `${tIn("tr", "Project settings")} ${p.path}`, closeFirst: true, activate: () => openSettings(p.path),
      })),
    ], this.input.value());
    // Disambiguate equal names by project.
    const count = new Map();
    for (const { name } of list) count.set(name, (count.get(name) ?? 0) + 1);
    for (const s of list) if (s.project && count.get(s.name) > 1) s.bottom += ` · ${s.project}`;
    // Show waiting items first for an empty query.
    return this.input.value().trim() ? list : list.sort((a, b) => Number(Boolean(b.waiting)) - Number(Boolean(a.waiting)));
  }

  activate(result, cx) {
    if (!result) return;
    try {
      if (result.deferred) return result.activate(cx, () => closeSearch(this.p.overlay));
      if (result.closeFirst) closeSearch(this.p.overlay);
      result.activate();
      if (!result.closeFirst) closeSearch(this.p.overlay);
    } catch (e) {
      this.error = String(e?.message ?? e);
      cx.notify();
    }
  }

  key(e, cx) {
    if (e.key === "escape") {
      cx.stop_propagation();
      closeSearch(this.p.overlay);
    } else if (e.key === "down" || e.key === "up") {
      const n = this.results().length;
      cx.stop_propagation();
      if (!n) return;
      this.selected = (Math.min(this.selected, n - 1) + (e.key === "down" ? 1 : n - 1)) % n;
      this.scroll.scroll_to_item(this.selected);
      cx.notify();
    }
  }

  render(cx) {
    this.access.sync(cx);
    const colors = color();
    const results = this.results();
    const { state, errors } = this.access.read();
    const box = glassWindow(v_flex().id("search").track_focus(this.focusHandle).h(450).min_h(0).p(8).rounded(radius("panel"))
      .border_1().border_color(colors.border).bg(colors.popover).text_color(colors.foreground)
      .text_size(14).line_height("20px")
      .on_key_down((e, cx) => this.key(e, cx))
      .child(glassArea(h_flex().flex_none().h(44).px(12).mb(8).items_center().rounded(pill(44)).border_1().border_color(colors.border).bg(colors.popover), pill(44))
        .child(Input.new(this.input).w_full().text_size(16)))
      .child(v_flex().id("search-results").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.scroll)
        .children(results.map((s, i) => glassRow(Button.new(`search-${i}`).h(40).flex().flex_none().items_center().gap(12).px(8)
          .rounded(radius("row")).bg(i === this.selected ? colors.selected : colors.popover), i === this.selected)
          .hover((el) => el.bg(colors.hover)).cursor_pointer()
          .on_click((_e, cx) => this.activate(s, cx))
          .child(div().flex_1().min_w_0().truncate().child(s.name))
          .child(div().max_w(240).truncate().text_size(13).text_color(colors.muted).child(s.bottom))))
        .when(!results.length, (el) => el.child(div().px(4).py(8).text_size(13).text_color(colors.muted)
          .child(state === "loading" ? t("Reading boards…") : t("No results. Try a shorter word.")))))
      .when(Boolean(this.error || errors.length), (el) => el.child(div().px(4).text_color(colors.blocked)
        .child(this.error ?? errors[0].message))));
    // A centered 76% dialog starts 12% below the top.
    return v_flex().size_full().child(box)
      .child(div().flex_1().on_mouse_down("left", () => closeSearch(this.p.overlay)));
  }
}
