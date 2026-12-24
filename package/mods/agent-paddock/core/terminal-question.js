/** Find the active tab's pane and a question tied to its terminal. */
export function terminalQuestion({ panes, tab, focusHandle, lastPane, tasks }) {
  const list = panes.filter((p) => p.tab === tab);
  const pane = list.find((p) => p.pane === focusHandle?.pane)
    ?? list.find((p) => p.focused)
    ?? list.find((p) => p.zoomed)
    ?? (list.length === 1 ? list[0] : list.find((p) => p.pane === lastPane));
  const address = pane && focusHandle?.pane === pane.pane ? focusHandle.shown ?? pane.terminal : pane?.terminal;
  const record = address ? tasks.find(({ task }) => task.question &&
    (task.question.agent ?? task.writerAgent) === address) ?? null : null;
  return { pane: pane?.pane, record };
}
