import { programTool } from "./summary.js";

// Find child agents without a pane that close with their parent terminal.

/** Skip children with a pane, a herdr.space label or outlive-parent, including their descendants. */
export function childTerminals(terminalList, closedItems, hasPanes) {
  const remaining = new Set(hasPanes);
  const seen = new Set(closedItems);
  const order = [...closedItems];
  const bottom = [];
  for (let i = 0; i < order.length; i++) {
    for (const t of terminalList) {
      if (t.parent !== order[i] || seen.has(t.address)) continue;
      if (remaining.has(t.address) || t.labels?.["herdr.space"] || t.die_with_parent === false) continue;
      seen.add(t.address);
      order.push(t.address);
      if (t.state === "live") bottom.push(t);
    }
  }
  return bottom;
}

/** Recognize live agent programs, including children without panes. */
export const agentTerminal = (t) =>
  // Claude can have program.agent set to false. A known tool is enough.
  t?.state === "live" && Boolean(t.status) && Boolean(t.program) && !t.program.shell &&
  (t.program.agent === true || programTool(t.program) !== null);
