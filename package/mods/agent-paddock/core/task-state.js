// Derive shared decisions from the task stage and question.

import { tIn } from "./language.js";

const APPROVAL_OPTIONS = [tIn("en", "Approve"), tIn("tr", "Approve")];

/** An approval follows review. A question can mark approval explicitly or offer the localized Approve option. A review waiting without a question is also an approval. */
export const awaitingApproval = (task) => task.stage === "waiting" && task.previousStage === "review" &&
  (!task.question || (task.question.approval ?? task.question.options.some((s) => APPROVAL_OPTIONS.includes(s))) === true);

/** Show the agent asking the question, or otherwise the writer followed by the reviewer. */
export const terminalCandidates = (task) => (task.question
  ? [task.question.agent ?? task.writerAgent]
  : [task.writerAgent, task.reviewerAgent]).filter(Boolean);

/** Prefer the selected card's agent, then a waiting agent, then the first working agent in the selected project. */
export function splitAgent({ card, pendingItems, tasks, agent }) {
  const first = (path, addresses) => addresses.map((address) => agent(path, address)).find(Boolean);
  const chosen = card && first(card.path, terminalCandidates(card.task));
  if (chosen) return chosen;
  for (const b of pendingItems) {
    const a = b.kind === "question" ? first(b.path, terminalCandidates(b.task)) : b.agent;
    if (a) return a;
  }
  for (const { path, task } of tasks) {
    if (task.stage === "done") continue;
    const a = [task.writerAgent, task.reviewerAgent].map((address) => agent(path, address)).find((x) => x?.status === "working");
    if (a) return a;
  }
  return null;
}

/** Restore split focus only when the target or observed focus changes. An unknown focus is possible while the block is hidden. */
export function terminalDecision(target, isFocused, previousTarget, previousFocus) {
  const another = Boolean(target) && isFocused !== target;
  return {
    focusItem: another && (target !== previousTarget || isFocused !== previousFocus),
    show: target && (isFocused === null || isFocused === target) ? target : null,
  };
}
