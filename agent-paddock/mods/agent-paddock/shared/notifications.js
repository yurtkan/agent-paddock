import { setLanguage, t } from "../core/language.js";
import { randomUUID } from "crypto";
import { closeOverlay, focused, openOverlay, setShared, shared, settings, window } from "herdr";
import { notificationHidden, notificationPlacement, CARD_EDGE, questionIdentity } from "../core/speed.js";
import { pendingList, programTool } from "../core/summary.js";
import { NOTIFICATION_SUBMISSION, NOTIFICATION_CLOSED, NOTIFICATION_METRICS, NOTIFICATION_DRAFT } from "../screens/notification.js";
import { closedItems } from "../core/interaction.js";
import { BoardAccess } from "./board.js";
import { activeScreen, listState, projects, selectedProject } from "./project.js";
import { allLocalAgents } from "./reply.js";
import { searchOpen } from "./git.js";

const SEEN = "agent-paddock.seenNotifications";
const agentLabel = (a, address) => a?.pane_name || a?.program?.name || a?.name || address || t("Agent");
const PEEK = "agent-paddock.notificationPeek";
/** Include board questions and blocked agents without a question, including child agents. Restrict to the selected project when present. */
export function pendingItems(tasks, projectListView, selected = null) {
  const list = pendingList(tasks, allLocalAgents(), new Map(projectListView.map((p) => [p.path, p.spaceList])));
  return selected ? list.filter((b) => (b.kind === "question" ? b.path === selected.path : selected.spaceList.includes(b.agent.space))) : list;
}

export class Notifications {
  constructor() {
    this.access = new BoardAccess(() => listState() === "loading" ? null : projects().map((p) => p.path), () => window()?.visible !== false);
    this.seen = new Set(shared(SEEN) ?? []);
    this.obstacles = new Set();
  }

  tick(cx) {
    setLanguage(shared("agent-paddock.settings")?.language);
    if (window()?.visible === false) {
      this.access.close();
      return;
    }
    this.access.sync(cx);
    // Close an open card when notifications are disabled. Badge counts are independent.
    if (shared("agent-paddock.settings")?.notification === false) {
      if (this.isOpen) closeOverlay(this.isOpen.id);
      this.isOpen = null;
      return;
    }
    // Clear expired search records so a notification can open without another click.
    if (searchOpen()) return;
    const { state, tasks } = this.access.read();
    if (state === "loading") return;
    const drafts = shared(NOTIFICATION_DRAFT) ?? {};
    const completed = Object.keys(drafts).length
      ? closedItems(Object.keys(drafts), this.access.read(), this.access.paths()) : [];
    if (completed.length) {
      setShared(NOTIFICATION_DRAFT, Object.fromEntries(Object.entries(drafts).filter(([a]) => !completed.includes(a))));
    }
    const closed = shared(NOTIFICATION_CLOSED);
    if (this.isOpen?.example === closed) this.isOpen = null;
    const agentList = allLocalAgents();
    const projectList = projects();
    const questions = tasks.filter(({ task }) => task.question).map(({ path, task }) => {
      const address = task.question.agent ?? task.writerAgent;
      const a = agentList.find((a) => a.address === address);
      return { identity: questionIdentity(path, task), path, task, address, agent: agentLabel(a, address),
        project: projectList.find((p) => p.path === path)?.name ?? path, tool: programTool(a?.program) ?? task.writer?.tool ?? null };
    });
    const obstacles = agentList.filter((a) => a.status === "blocked").map((a) => {
      const p = projectList.find((p) => p.spaceList.includes(a.space));
      return { identity: JSON.stringify([a.address, a.since ?? null]),
        path: p?.path ?? null, project: p?.name ?? a.space_name ?? t("Terminal"),
        agent: agentLabel(a, a.address), address: a.address, tool: programTool(a.program) };
    });
    const targets = [...questions, ...obstacles.filter((e) => !questions.some((s) => s.address === e.address && s.path === e.path))];
    const screen = activeScreen();
    const selected = selectedProject()?.path;
    const terminal = focused()?.terminal;
    const hidden = (h) => notificationHidden(screen, selected, h, terminal);
    if (this.isOpen && shared(NOTIFICATION_SUBMISSION) !== this.isOpen.example) {
      const target = targets.find((h) => h.identity === this.isOpen.identity);
      if (!target || hidden(target)) {
        closeOverlay(this.isOpen.id);
        this.isOpen = null;
      } else {
        this.positionAt(target);
      }
    }
    this.obstacles = new Set(obstacles.filter((e) => this.obstacles.has(e.identity) ||
      questions.some((s) => s.path === e.path && s.address === e.address)).map((e) => e.identity));
    let hasChanged = false;
    for (const h of targets) {
      const seen = h.task ? this.seen : this.obstacles;
      if (seen.has(h.identity)) continue;
      if (!hidden(h)) {
        if (this.isOpen || !this.positionAt(h)) continue;
      }
      seen.add(h.identity);
      hasChanged ||= Boolean(h.task);
    }
    if (hasChanged) setShared(SEEN, [...this.seen]);
  }

  positionAt(target) {
    const previous = this.isOpen;
    const zoom = settings().zoom ?? 1;
    const view = globalThis.window.viewport_size();
    const limit = notificationPlacement(view, zoom);
    if (!limit) return false;
    const metrics = shared(NOTIFICATION_METRICS);
    const peek = shared(PEEK) === target.identity;
    const sameDimension = previous?.width === limit.width && previous?.maxHeight === limit.maxHeight && previous?.zoom === zoom;
    const currentMetrics = metrics?.example === previous?.example ? metrics : null;
    const contentHeight = sameDimension ? (currentMetrics?.height ?? previous.contentHeight) : null;
    const { at, width, maxHeight } = notificationPlacement(view, zoom, contentHeight);
    if (sameDimension && previous.contentHeight === contentHeight && previous.at.x === at.x && previous.at.y === at.y) return true;

    // Measure the natural height before anchoring the card to the bottom right.
    // The measuring copy is invisible and cannot receive focus. Give each overlay a new instance ID.
    const example = randomUUID();
    const error = (currentMetrics ? currentMetrics.error : previous?.error) ?? null;
    const position = contentHeight == null ? { x: at.x, y: CARD_EDGE * zoom } : at;
    const id = openOverlay({ mod: "agent-paddock", kind: "window", frame: "none", at: position, width,
      props: { component: "notification", example, width, maxHeight, zoom, contentHeight, error, peek, ...target } });
    this.isOpen = { id, example, identity: target.identity, at, width, maxHeight, zoom, contentHeight, error };
    if (previous) closeOverlay(previous.id);
    return true;
  }

  close() {
    this.access.close();
    if (this.isOpen) closeOverlay(this.isOpen.id);
  }
}
