// One mod hosts all views. Layout nodes choose a component through their props.
import { View, div } from "gpui-kit";
import { props, nextCommand, checking, setShared } from "herdr";
import { setLanguage, t } from "./core/language.js";
import { paddockSettings } from "./shared/settings.js";
import Menu from "./screens/menu.js";
import Header from "./screens/header.js";
import Tabs from "./screens/tabs.js";
import ProjectMenu from "./screens/project-menu.js";
import NewProject from "./screens/new-project.js";
import EmptyTerminal from "./screens/empty-terminal.js";
import Approval from "./screens/approval.js";
import Pane from "./screens/pane.js";
import LaunchMenu from "./screens/launch-menu.js";
import Overview from "./screens/overview.js";
import Tasks from "./screens/tasks.js";
import Sidebar from "./screens/sidebar.js";
import Usage from "./screens/usage.js";
import Office from "./screens/office.js";
import Search from "./screens/search.js";
import Settings from "./screens/settings.js";
import Notification from "./screens/notification.js";
import TaskTitle, { TaskEmpty } from "./screens/task-title.js";
import ThemeMenu from "./screens/theme-menu.js";
import PaddockSettings from "./screens/paddock-settings.js";
import MachineMenu from "./screens/machine-menu.js";

// Read the current language before handling commands or rendering.
const applyLanguage = () => setLanguage(paddockSettings().language);

// Spacer for layout gaps.
class Gap { render() { return div(); } }

const COMPONENTS = {
  menu: Menu, header: Header, tabs: Tabs, "project-menu": ProjectMenu, "new-project": NewProject,
  "empty-terminal": EmptyTerminal, approval: Approval, pane: Pane, "launch-menu": LaunchMenu,
  overview: Overview, tasks: Tasks, "terminal-sidebar": Sidebar, usage: Usage, office: Office, search: Search, settings: Settings, notification: Notification, "task-title": TaskTitle, gap: Gap,
  "task-empty": TaskEmpty, "theme-menu": ThemeMenu, "paddock-settings": PaddockSettings, "machine-menu": MachineMenu,
};

export default class AgentPaddock extends View {
  init(_props, cx) {
    applyLanguage();
    const p = props() ?? {};
    // Apply the Overview startup preference once before restoring the previous screen.
    if (p.component === "header" && !checking() && !sessionStorage.getItem("agent-paddock.opened")) {
      sessionStorage.setItem("agent-paddock.opened", "1");
      if (paddockSettings().startup === "overview") setShared("agent-paddock.screen", "overview");
    }
    const Component = COMPONENTS[p.component ?? "overview"];
    this.component = Component ? new Component(this, p) : null;
    this.component?.init?.(cx);
    if ((this.component?.focusElement || this.component?.command) && !checking()) cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        applyLanguage();
        if (command === "focus") this.component.focusElement?.();
        else this.component.command?.(command);
        cx.notify();
      }
    });
  }
  render(cx) {
    applyLanguage();
    return this.component ? this.component.render(cx) : div().child(t("Unknown view"));
  }
  async close(cx) { await this.component?.close?.(cx); }
}
