// Read and watch .herdr/board.json in each project. The board CLI owns writes.
import { t } from "../core/language.js";
import { readTextFile, watchFolder, window, checking } from "herdr";
import { parse } from "../core/board.js";
import { runNode } from "./quota.js";

const POLL_INTERVAL = 3000;
const folderPath = (path) => `${path.replace(/[\\/]+$/, "")}/.herdr`;
export const filePath = (path) => `${folderPath(path)}/board.json`;

/** Read the latest file directly when a watch is absent or could be stale. */
export async function readBoard(path) {
  const text = await readTextFile(filePath(path));
  return text === null ? null : parse(text);
}

async function boardCommand(path, command, value) {
  const result = await runNode("board.mjs", ["--project", path, command, value]);
  if (result.code !== 0) throw new Error(result.stderr.trim() || t("The board command failed. Try again."));
  return JSON.parse(result.stdout);
}

export class BoardAccess {
  /** A null folder list means projects are still loading. The visibility callback checks the screen and window. */
  constructor(paths, visible) {
    this.paths = paths;
    this.visible = visible;
    this.records = new Map();
  }

  /** Reconcile the watchers with the selection. Defer work when called from render. */
  sync(cx) {
    if (checking() || this.inOrder) return;
    const paths = this.paths() ?? [];
    const hasChanged = paths.length !== this.records.size || paths.some((path) => !this.records.has(path));
    const toRead = window()?.visible !== false && [...this.records.values()].some((k) => k.dirty);
    if (!hasChanged && !toRead) return;
    this.inOrder = true;
    cx.spawn(async (cx) => {
      await cx.sleep(0);
      this.inOrder = false;
      // Skip starting watchers if the window or screen became hidden.
      if (this.visible()) this.apply(cx);
    });
  }

  apply(cx) {
    if (window()?.visible !== false) {
      for (const record of this.records.values()) {
        if (!record.dirty) continue;
        record.dirty = false;
        cx.spawn((cx) => this.load(cx, record));
      }
    }
    const paths = this.paths() ?? [];
    for (const [path, record] of this.records) {
      if (paths.includes(path)) continue;
      this.drop(record);
      this.records.delete(path);
    }
    for (const path of paths) {
      if (this.records.has(path)) continue;
      const record = { path, text: undefined, board: null, error: null, readAt: false, cancelled: false, watching: null, dirty: false, order: 0 };
      this.records.set(path, record);
      cx.spawn((cx) => this.watch(cx, record));
    }
  }

  // If .herdr is absent, poll the file without watching the project root.
  async watch(cx, record) {
    let watchable = false;
    while (!record.cancelled) {
      let pending = null;
      // Start watching before reading to catch intervening writes.
      if (watchable) {
        try {
          record.watching = watchFolder(folderPath(record.path));
          pending = record.watching.then(() => true, () => false);
        } catch {
          record.watching = null;
        }
      }
      // Process changes received while hidden when the window returns.
      if (!pending || window()?.visible !== false) await this.load(cx, record);
      else record.dirty = true;
      if (record.cancelled) break;
      if (pending) {
        if (!(await pending)) await cx.sleep(POLL_INTERVAL);
      } else if (!watchable && record.text != null) {
        watchable = true;
      } else {
        await cx.sleep(POLL_INTERVAL);
        watchable = record.text != null;
      }
    }
    record.watching?.cancel();
  }

  async load(cx, record) {
    const order = ++record.order;
    let text = null;
    let board = null;
    let error = null;
    try {
      text = await readTextFile(filePath(record.path));
      board = text === null ? null : parse(text);
    } catch (e) {
      error = `${e?.message ?? e}. ${t("Fix {file}.", { file: filePath(record.path) })}`;
    }
    // A newer read supersedes this result.
    if (order !== record.order) return;
    if (record.readAt && text === record.text && error === record.error) return;
    Object.assign(record, { text, board, error, readAt: true });
    cx.notify();
  }

  /** Return the board state, task records and errors. */
  read() {
    const paths = this.paths();
    const records = (paths ?? []).map((path) => this.records.get(path));
    const tasks = records.flatMap((k) => (k?.board?.tasks ?? []).map((task) => ({ path: k.path, task, board: k.board })));
    const errors = records.filter((k) => k?.error).map((k) => ({ path: k.path, message: k.error }));
    const state = !paths || records.some((k) => !k?.readAt) ? "loading"
      : tasks.length ? "full" : errors.length ? "error" : "empty";
    return { state, tasks, errors };
  }

  board(path) { return this.records.get(path)?.board ?? null; }

  /** Send a whitelisted CLI operation and return the step needed for undo. */
  async change(cx, path, operation) {
    const result = await boardCommand(path, "operation", JSON.stringify(operation));
    await this.refresh(cx, path);
    return { path, ...result };
  }

  async undoLast(cx, step) {
    await boardCommand(step.path, "undo", step.identity);
    await this.refresh(cx, step.path);
  }

  async refresh(cx, path) {
    const record = this.records.get(path);
    if (record) await this.load(cx, record);
  }

  drop(record) {
    record.cancelled = true;
    record.watching?.cancel();
  }

  close() {
    for (const record of this.records.values()) this.drop(record);
    this.records.clear();
  }
}
