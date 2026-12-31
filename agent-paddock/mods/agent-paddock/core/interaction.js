// Shared interaction rules for Tasks, Overview and the header.
import { t } from "./language.js";
import { questionIdentity } from "./speed.js";

/** A reply draft belongs to a project, task number and question timestamp. */
export class Drafts {
  record = new Map();

  take(path, task) { return task.question ? this.record.get(questionIdentity(path, task)) ?? null : null; }

  /** Release records for closed questions. */
  drop(data, paths) {
    for (const key of closedItems(this.record.keys(), data, paths)) this.record.delete(key);
  }

  /** Create the missing entry and return true. Call this outside render. */
  install(path, task, generate) {
    if (!task.question) return false;
    const key = questionIdentity(path, task);
    if (this.record.has(key)) return false;
    this.record.set(key, generate(key));
    return true;
  }
}

/** Return closed question keys for projects with a successful board read. */
export function closedItems(keys, { state, tasks, errors }, paths) {
  if (state === "loading") return [];
  const readValue = new Set(paths);
  for (const h of errors) readValue.delete(h.path);
  const isOpen = new Set(tasks.filter((k) => k.task.question).map((k) => questionIdentity(k.path, k.task)));
  return [...keys].filter((a) => !isOpen.has(a) && readValue.has(JSON.parse(a)[0]));
}

/** Clear the input only if it still holds the text that was sent. */
export const shouldClear = (inSpace, sent) => inSpace === sent;

/** Capture the selected project when the header requests a task. */
export const taskRequest = (name, path, identity) => ({ name, path, identity });

/** A second request focuses the existing form and preserves its draft. */
export const requestJob = (request, formOpen) =>
  (!request ? null : request.name === "undoLast" ? "undoLast" : formOpen ? "focusItem" : "next");

/** A request for a closed project leaves the project unselected. */
export const formProject = (requested, paths, selected) =>
  (requested ? (paths.includes(requested) ? requested : null) : selected ?? paths[0] ?? null);

/** Recheck the observed assignment against the current board. Dragging requires an empty, unlocked card. */
export function linkError(board, number, { renderedWriter, isAgentInProject, isWriterLive, drag }) {
  const task = board?.tasks.find((g) => g.number === number);
  if (!task) return t("The task no longer exists.");
  if (!isAgentInProject) return t("The agent is not in this task's project.");
  if (task.stage === "done") return t("This task is done.");
  if (task.writerAgent !== renderedWriter) return t("The card's agent changed. Try again.");
  if (!drag) return null;
  if (isWriterLive) return t("This task already has an agent.");
  const pending = task.dependsOn.find((n) => board.tasks.find((g) => g.number === n)?.stage !== "done");
  return pending ? t("T-{number} must be done first.", { number: pending }) : null;
}
