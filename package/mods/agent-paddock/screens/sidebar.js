import { t } from "../core/language.js";
import { div } from "gpui-kit";
import { Button, h_flex, v_flex } from "gpui-base";
import { agents, checking, notify, panes, run, setAgentOrder } from "herdr";
import { programTool } from "../core/summary.js";
import { quotaHeading, quotaContent, quotaNote } from "../shared/quota-view.js";
import { watchQuota } from "../shared/quota-data.js";
import { agentLabel, agentState, toolSquare, heading, statePoint, message, glassEnabled, glassCard, glassRow, radius } from "../shared/components.js";
import { activeScreen, listState, projectLabel, projectAgents, selectedProject, localAgents, localSpaces } from "../shared/project.js";
import { STATE_TITLE, METRICS, color } from "../shared/theme.js";
import { selectRemoteAgents, readRemoteTerminal } from "./watcher.js";

const ORDER = { blocked: 0, done: 1, working: 2, idle: 3 };

function goToTerminal(agent) {
  try {
    run("agent.focus", { terminal: agent.address });
    // Preview child agents. Focus their pane when one exists.
    if (panes().some((p) => p.terminal === agent.address)) run("pane.focus", { terminal: agent.address });
  } catch (error) {
    notify({ title: t("Couldn't open the terminal"), body: String(error?.message ?? error), level: "error" });
  }
}

function agentRow(agent, project, stateName) {
  const colors = color();
  const name = agentLabel(agent);
  const state = t(STATE_TITLE[stateName] ?? t("Open"));
  const row = Button.new(`sidebar-agent-${agent.address}`).w_full().flex().flex_none().items_center().h(56).px(8).rounded(radius("row"))
    .border_1().border_color("#00000000")
    .when(agent.focused, (el) => el.bg(colors.selected))
    .hover((s) => s.bg(colors.hover)).focus((s) => s.border_color(colors.focusStroke)).cursor_pointer()
    .selected(agent.focused)
    .accessibility_label(`${name}, ${agent.program.name}, ${project}, ${state}`)
    .on_click(() => goToTerminal(agent))
    .child(v_flex().w_full().min_w_0().line_height("20px")
      .child(h_flex().items_center().gap(8).child(toolSquare(programTool(agent.program)))
        .child(div().truncate().text_size(14).line_height("20px").font_medium().text_color(colors.foreground).child(name)))
      .child(h_flex().items_center().justify_between().gap(8)
        .child(quotaNote(project).min_w_0().truncate())
        .child(statePoint(stateName, { labeled: true }))));
  return glassRow(row, agent.focused);
}

export default class Sidebar {
  init(cx) { watchQuota(cx, "terminal"); }

  agentList() {
    const list = v_flex().gap(4);
    const project = selectedProject();
    const remote = readRemoteTerminal(project);
    const state = remote?.state ?? listState();
    const stateOf = (agent) => remote ? agent.status : agentState(agent.address, agent.status);
    let agentList = [];
    if (state === "ready") {
      if (remote) agentList = selectRemoteAgents(remote, agents());
      else agentList = project ? projectAgents(project) : localAgents();
    }
    agentList.sort((a, b) => ORDER[stateOf(a)] - ORDER[stateOf(b)]);
    if (!checking() && activeScreen() === "terminal") setAgentOrder(agentList.map((a) => a.address));
    if (state === "loading") return list.child(quotaNote(remote ? t("Connecting to remote machine…") : t("Loading agents…")));
    if (state === "unavailable") {
      return list.child(remote
        ? message(t("Can't reach the remote machine"), t("Check the connection to {machine} in the Machines menu.", { machine: remote.machine }), { error: true, kind: "innerCard" })
        : message(t("Couldn't get the agent list"), t("Check the Herdr connection."), { error: true, kind: "innerCard" }));
    }
    if (!agentList.length) {
      const emptyText = remote ? t("No open agents on this machine") : project ? t("No open agents in this project") : t("No open agents");
      return list.child(message(emptyText, t("Agents show up here once you start one."), { kind: "innerCard" }));
    }

    const spaceList = remote?.spaceList ?? localSpaces();
    const names = new Map(spaceList.map((s) => [s.id, !remote && s.folder ? projectLabel(s.folder) : s.name]));
    return list.children(agentList.map((agent) => agentRow(agent, project?.name ?? names.get(agent.space) ?? agent.space_name, stateOf(agent))));
  }

  render() {
    const colors = color();
    const now = Date.now();
    const usage = v_flex().flex_none().gap(8)
      .child(quotaHeading("terminal", t("Usage")))
      .child(quotaContent(now, true));
    const glass = glassEnabled();
    // Align the title with text in the inset rows.
    const agentList = v_flex().flex_none().gap(12)
      .child(heading(t("Open agents")).when(glass, (el) => el.px(8).pt(8)))
      .child(v_flex().when(!glass, (el) => el.mx(-8)).child(this.agentList()));
    const panel = v_flex().id("sidebar-panel").size_full().min_h(0).overflow_y_scrollbar();
    // Separate the two floating glass cards with a gap.
    if (glass) {
      return panel.p(METRICS.edge).gap(METRICS.edge)
        .child(glassCard(usage.p(16).border_1()))
        .child(glassCard(agentList.p(8).border_1(), { kind: "panel" }));
    }
    return panel.border_l_1().border_color(colors.border).bg(colors.page).px(16).py(16)
      .child(usage)
      .child(agentList.mt(24).pt(16).border_t_1().border_color(colors.border));
  }
}
