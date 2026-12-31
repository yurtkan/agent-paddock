import { undoMessages } from "./language/core-tr.js";

// Track undo history and board write order by project.

const queue = new Map();

/** Run requests with the same key sequentially in arrival order. */
export function inOrder(key, operation) {
  const result = (queue.get(key) ?? Promise.resolve()).then(operation);
  queue.set(key, result.catch(() => {}));
  return result;
}

/** Record each step inside the project's write queue to preserve board write order. */
export class History {
  steps = [];

  add(step) {
    if (step.identity) this.steps = [...this.steps.slice(-9), step];
  }

  lastPath() { return this.steps.at(-1)?.path; }

  /** External board changes invalidate that project's history. Pruning invalidates only the missing step. */
  async undoLast(path, apply) {
    const step = this.steps.findLast((a) => a.path === path);
    if (!step) return false;
    try {
      await apply(step);
    } catch (e) {
      const message = String(e?.message ?? e);
      if ([undoMessages.changed, "The board changed in the meantime"].some(text => message.includes(text))) this.steps = this.steps.filter((a) => a.path !== path);
      else if ([undoMessages.pruned, "This step can no longer be undone"].some(text => message.includes(text))) this.steps = this.steps.filter((a) => a !== step);
      throw e;
    }
    this.steps = this.steps.filter((a) => a !== step);
    return true;
  }
}
