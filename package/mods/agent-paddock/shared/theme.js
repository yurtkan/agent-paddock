// Read layout palette colors and define the remaining status, tool and project colors here.
import { shared, theme } from "herdr";
import { palette } from "../core/themes.js";

export const THEME = "agent-paddock.theme";
/** Describe a missing background image. */
export const THEME_IMAGE_ERROR = "agent-paddock.themeImageError";
/** Keep preview opacity separate from the saved selection while dragging. */
export const THEME_PREVIEW = "agent-paddock.transparencyPreview";

export function color() {
  const p = palette(shared(THEME));
  return {
    ...theme(),
    // Use the opaque surface when the layout's background color is transparent.
    surface: p.surface,
    page: p.page,
    terminal: p.terminal,
    side: p.side,
    // Choose primary button colors together to preserve contrast.
    primary: p.accent,
    primaryText: p.accentText,
    onAccent: p.onAccent,
    focusStroke: p.focusStroke,
    onChip: p.chip,
    track: `${p.text}24`,
    blockbg: p.blocked,
    blockEdge: "#ffb08a80",
    blockLine: "#ffb08a4d",
    columnOrder: "#ffb08a59",
    // Foreground color for orange badges and labels.
    badge: "#2b1206",
    glassButton: "#ffffff12",
    glassSelected: "#ffffff24",
    claude: "#e58a67",
    codex: "#d3e3e6",
    agy: "#7db4ef",
    projects: ["#8fdccb", "#d3b6ee", "#eed08a"],
  };
}

export const TOOL_TITLE = { claude: "Claude", codex: "Codex", agy: "Antigravity" };
export const STATE_TITLE = { working: "Working", blocked: "stage|Waiting for you", done: "Done", idle: "Idle" };
export const METRICS = { menu: 200, narrowMenu: 60, top: 72, side: 300, button: 36, edge: 12 };

export const QUOTA_TITLE = { "five-hour": "5-hour limit", weekly: "Weekly limit" };
