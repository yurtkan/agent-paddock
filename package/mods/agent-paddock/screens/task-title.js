// Identify the terminal below the split board and offer a fullscreen action.
import { t } from "../core/language.js";
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { checking, focused, shared, window } from "herdr";
import { agentLabel, agentState, toolSquare, button, statePoint } from "../shared/components.js";
import { programTool } from "../core/summary.js";
import { allLocalAgents } from "../shared/reply.js";
import { activeScreen } from "../shared/project.js";
import { color } from "../shared/theme.js";
import { SPLIT, isTerminalOpen, goToTerminal } from "./tasks.js";

// Use the same agent for the title and the action.
// Hide the title when focus no longer matches the address verified by Tasks.
const shown = () => {
  const address = shared(SPLIT) ?? null;
  const isFocused = focused()?.agent ?? null;
  return address && (!isFocused || isFocused === address) ? address : null;
};

export class TaskEmpty {
  render() {
    const colors = color();
    return div().size_full().p(16).text_size(13).line_height("20px").text_color(colors.muted)
      .child(t("No open terminals. One appears here when you start a task."));
  }
}

export default class TaskHeading {
  init(cx) {
    if (checking()) return;
    // Redraw the title when focus changes.
    cx.timer.every(250, (cx) => {
      if (window()?.visible !== true || activeScreen() !== "tasks" || !isTerminalOpen()) return;
      const terminal = shown();
      if (terminal === this.terminal) return;
      this.terminal = terminal;
      cx.notify();
    });
  }

  render() {
    const colors = color();
    const terminal = shown();
    if (!terminal) return div().size_full();
    const agent = allLocalAgents().find((a) => a.address === terminal);
    return h_flex().size_full().items_center().gap(12).px(16).text_size(14).line_height("20px")
      .border_b_1().border_color(colors.border).bg(colors.surface).text_color(colors.foreground)
      .when(Boolean(agent), (el) => el
        .child(toolSquare(programTool(agent.program)))
        .child(div().min_w_0().truncate().font_semibold().child(agentLabel(agent)))
        .child(statePoint(agentState(agent.address, agent.status), { labeled: true })))
      .child(div().flex_1())
      // Fullscreen opens the parent of a child agent without a pane.
      .child(button("task-fullscreen",
        agent && agent.open !== agent.address ? t("Open parent terminal") : t("Open full screen"),
        () => goToTerminal(agent ?? { address: terminal, open: terminal })));
  }
}
