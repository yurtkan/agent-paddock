// Share the close rules for tabs and panes.
import { t } from "../core/language.js";
import { spaces, panes, terminals, run, openOverlay, shared } from "herdr";
import { parseSelection } from "../core/themes.js";
import { selectBody, helpers } from "./project.js";

/** Close directly after confirmation. Closing the final pane also closes its tab. */
export function closeNow({ tab, pane }) {
  const paneList = panes().filter((p) => p.tab === tab);
  // The pane may have closed or moved during confirmation.
  if (pane && !paneList.some((p) => p.pane === pane)) return;
  if (pane && paneList.length > 1) return run("pane.close", { pane });
  // Show the empty state before closing the last tab and changing spaces.
  const space = spaces().find((s) => s.tabs.some((colors) => colors.id === tab));
  if (space?.active && space.tabs.length === 1) selectBody("empty-terminal");
  run("tab.close", { id: tab, confirmed: true });
}

const busy = (colors) => colors.status === "working" || colors.status === "blocked";

/** Confirm if an affected agent or child agent is working or waiting. */
export function requestClose(target) {
  const closed = panes()
    .filter((p) => p.terminal && (target.pane ? p.pane === target.pane : p.tab === target.tab))
    .map((p) => p.terminal);
  const agent = terminals().find((colors) => closed.includes(colors.address) && busy(colors));
  const bottom = helpers(closed);
  if (!agent && !bottom.some(busy)) return closeNow(target);
  const extra = { n: bottom.length };
  const text = agent
    ? [t("{agent} is working. Closing it stops its work.", { agent: agent.program?.key ?? t("Agent") }),
      bottom.length ? t({ one: "{n} helper agent will close too.", other: "{n} helper agents will close too." }, extra) : ""].filter(Boolean).join(" ")
    : t({ one: "{n} helper agent will close too. Closing stops its work.", other: "{n} helper agents will close too. Closing stops their work." }, extra);
  openOverlay({ mod: "agent-paddock", kind: "dialog", modal: true, width: 400, height: 180,
    ...(parseSelection(shared("agent-paddock.theme")).glass && { frame: "none" }), props: { component: "approval", ...target, text } });
}
