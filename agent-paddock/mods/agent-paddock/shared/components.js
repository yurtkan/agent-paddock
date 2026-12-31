// Shared view components.
import { language, t } from "../core/language.js";
import { Background, div, PathBuilder, svg } from "gpui-kit";
import { h_flex, v_flex, Button, Popover, ScrollHandle } from "gpui-base";
import { agents, settings, shared, terminals } from "herdr";
import { programTool } from "../core/summary.js";
import { inList, moveHighlight } from "../core/selection.js";
import { glassBackground, labelBackground, cardBackground, parseSelection } from "../core/themes.js";
import { color, TOOL_TITLE, STATE_TITLE, METRICS, THEME, THEME_PREVIEW } from "./theme.js";

export const icon = (name, size = 16) => svg(`mods/agent-paddock/screens/icons/${name}.svg`).size(size).flex_none();

// Consume presses within window_drag blocks so controls do not drag the window.
export const withoutDrag = (el) => el.on_mouse_down("left", (_e, cx) => cx.stop_propagation());

export const glassEnabled = () => parseSelection(shared(THEME)).glass;
/** Inset page contents inside the solid panel. */
export const pagePadding = () => (glassEnabled() ? 0 : 16);

const BRIGHT = "#ffffff73";
const DIMMED = "#ffffff12";

// Light the top-left and bottom-right corners with gradients along the one-pixel edges.
// gpui renders gradients through paint_path.
function glassEdge(el, r) {
  const paint = (path, fill) => globalThis.window.paint_path(path.build(), fill).absolute();
  const strip = (angle, first, last) => paint(PathBuilder.fill()
    .add_polygon([["0%", "0%"], ["100%", "0%"], ["100%", "100%"], ["0%", "100%"]], true),
  Background.linear_gradient(angle, first, last));
  const spread = (x, y, sx, sy, fill) => paint(PathBuilder.stroke(1).move_to(x, y)
    .arc_to(r - 0.5, r - 0.5, 0, false, true, sx, sy), fill).size(r);
  return el
    .child(strip(90, BRIGHT, DIMMED).top(0).left(r).right(r).h(1))
    .child(strip(180, DIMMED, BRIGHT).right(0).top(r).bottom(r).w(1))
    .child(strip(90, DIMMED, BRIGHT).bottom(0).left(r).right(r).h(1))
    .child(strip(180, BRIGHT, DIMMED).left(0).top(r).bottom(r).w(1))
    .child(spread(0.5, r, r, 0.5, BRIGHT).top(0).left(0))
    .child(spread(0, 0.5, r - 0.5, r, DIMMED).top(0).right(0))
    .child(spread(r - 0.5, 0, 0, r - 0.5, BRIGHT).bottom(0).right(0))
    .child(spread(r, r - 0.5, 0.5, 0, DIMMED).bottom(0).left(0));
}

/** Keep the glass border transparent so hover and focus styles can still recolor it. */
export function glassSurface(el, r = radius("panel")) {
  if (!glassEnabled()) return el;
  const selection = shared(THEME);
  return glassEdge(el.rounded(r).bg(glassBackground(selection, shared(THEME_PREVIEW) ?? undefined))
    .border_color("#00000000"), r);
}

/** Use an opaque popup with glass corners. Preserve a border that conveys state. */
export function glassWindow(el, { frame = false } = {}) {
  if (!glassEnabled()) return el;
  const round = el.rounded(radius("panel"));
  return glassEdge(frame ? round : round.border_color("#00000000"), radius("panel"));
}

// An inner radius cannot exceed the outer radius after subtracting padding, except for pills.
// Use the inner card radius for a card inside a panel or another card.
const RADIUS = {
  panel: [20, 12], card: [16, 12], innerCard: [12, 8], row: [12, 8], dropdown: [16, 8], chip: [8, 4], button: [18, 8], space: [18, 8],
};
export const radius = (kind) => RADIUS[kind][glassEnabled() ? 0 : 1];
/** A pill radius is half its height. The alternate radius applies with glass disabled. */
export const pill = (height, closed = 8) => (glassEnabled() ? height / 2 : closed);

// Use a single highlight line for small repeated elements.
const topHighlight = (el, r) => el.child(div().absolute().top(0).left(r).right(r).h(1).bg("#ffffff24"));

/** Apply the readable glass surface after setting the component background, radius and border. */
export function glassCard(el, { selected = false, warning = false, kind = "card" } = {}) {
  if (!glassEnabled()) return el;
  const r = radius(kind);
  return topHighlight(el.rounded(r).bg(cardBackground(shared(THEME), warning ? "blocked" : selected ? "selected" : "card"))
    .border_color(warning ? color().blockEdge : "#ffffff14"), r);
}

/** Keep the input border for focus feedback. */
export function glassArea(el, r = radius("space")) {
  if (!glassEnabled()) return el;
  return el.rounded(r).bg(`${color().surface}cc`);
}

export function glassRow(el, selected = false, r = radius("row")) {
  if (!glassEnabled()) return el;
  const row = el.rounded(r);
  return selected ? topHighlight(row.bg("#ffffff24"), r) : row;
}

/** Large control groups use the full glass edge highlight. */
export const glassGroup = (el, r = 24) => glassSurface(el, r);

/** Wrap an untitled section in a card when glass is enabled. */
export const glassSection = (el, fill = 16) => (glassEnabled() ? glassCard(el.p(fill).border_1()) : el);

/** Inset the background pill slightly to avoid clipping in a scroll view. */
export function glassLabel(el) {
  const surface = labelBackground(shared(THEME));
  return surface ? el.px(8).py(2).my(-2).rounded(pill(24)).bg(surface) : el;
}

/** Use the foreground color for notes whose muted color could blend into Scenery. */
export function glassNote(el) {
  const { glass, surface } = parseSelection(shared(THEME));
  if (glass && surface === "scenery") return el.text_color(color().foreground);
  return labelBackground(shared(THEME)) ? h_flex().child(glassLabel(el)) : el;
}

export function button(id, text, click, { primary = false, closed = false } = {}) {
  const colors = color();
  const glass = glassEnabled();
  const item = withoutDrag(Button.new(id))
    .flex().items_center().justify_center().gap(8).h(METRICS.button).px(glass ? 16 : 12).rounded(radius("button")).flex_none()
    .border_1().border_color(primary || glass ? "#00000000" : colors.border)
    .bg(primary ? colors.primary : glass ? "#ffffff1a" : colors.selected)
    .text_color(primary ? colors.primaryText : colors.foreground)
    .text_size(14).line_height("20px").font_medium()
    .when(!closed, (el) => el.cursor_pointer()
      .hover((s) => (primary ? s.bg(colors.onAccent) : s.border_color(colors.muted)))
      .focus((s) => s.border_color(colors.foreground))
      .on_click((_e, cx) => click(cx)))
    .when(closed, (el) => el.disabled(true).opacity(0.45))
    .child(text);
  return glass && !primary ? topHighlight(item, radius("button")) : item;
}

// Read the header's published waiting list to override the status of agents with open questions.
export const agentState = (address, state) => (shared("agent-paddock.asking")?.includes(address) ? "blocked" : state);

// Use a hollow ring for idle. A supplied label replaces the state name.
export function statePoint(state, { labeled = false, text = null } = {}) {
  const colors = color();
  const c = colors[state] ?? colors.muted;
  const point = div().size(8).flex_none().rounded(4);
  return h_flex().items_center().gap(8).flex_none()
    .child(state === "idle" ? point.border_1().border_color(c) : point.bg(c))
    .when(labeled || text !== null, (el) => el.child(div().text_size(13).text_color(c)
      .when(state === "blocked", (el) => el.font_medium())
      .child(text ?? t(STATE_TITLE[state] ?? "Open"))));
}

export const toolSquare = (tool) => {
  const colors = color();
  return div().size(8).flex_none().rounded(2).bg(colors[tool] ?? colors.muted);
};

export const heading = (text) => div().text_size(15).line_height("20px").font_semibold().text_color(color().foreground).child(text);

// Keep versioned model IDs as written.
export const modelLabel = (model) => (model === "default" ? ""
  : /^[a-z\u00e7\u011f\u0131\u00f6\u015f\u00fc]+$/.test(model) ? model[0].toLocaleUpperCase(language()) + model.slice(1) : model);
export const toolLabel = (a) => (a ? [TOOL_TITLE[a.tool], modelLabel(a.model)].filter(Boolean).join(" ") : t("Not selected"));

/** Prefer the assigned agent name, then terminal title, then tool name. */
export function agentLabel(agent, terminalList) {
  const address = typeof agent === "string" ? agent : agent?.address;
  // Views that show many names can pass a terminal lookup map.
  const terminal = terminalList instanceof Map ? terminalList.get(address) : terminals().find((colors) => colors.address === address);
  const a = typeof agent === "string" ? agents().find((x) => x.address === address) : agent;
  const program = a?.program ?? terminal?.program;
  return terminal?.name || a?.pane_name || a?.title || terminal?.title
    || TOOL_TITLE[programTool(program)] || program?.name || address || t("Agent");
}

// Show the tool, agent label and state. Give waiting agents a warm background.
// A press handler can start a drag.
export function agentChip(id, { tool, name, state, label, tooltip, press = null }) {
  const colors = color();
  const waiting = state === "blocked";
  const point = div().size(8).flex_none().rounded(4);
  const chip = Button.new(id)
    .on_mouse_down("left", (e, cx) => {
      cx.stop_propagation();
      press?.(e, cx);
    })
    .flex().items_center().gap(8).min_w_0().h(28).px(8).rounded(radius("chip")).cursor_pointer()
    .border_1().border_color("#00000000").text_size(13).line_height("20px").text_color(colors.foreground)
    .bg(waiting ? colors.blockbg : glassEnabled() ? "#ffffff14" : colors.selected)
    .hover((s) => s.bg(colors.onChip)).focus((s) => s.border_color(colors.focusStroke))
    .accessibility_label(label ?? `${TOOL_TITLE[tool] ?? t("Agent")}, ${name}, ${t(STATE_TITLE[state] ?? "Open")}${tooltip ? `, ${tooltip}` : ""}`)
    .when(Boolean(tooltip), (el) => el.tooltip(tooltip))
    .child(toolSquare(tool))
    .child(div().flex_1().min_w_0().truncate().child(name))
    .child(state === "idle" || !colors[state] ? point.bg(colors.idle) : point.bg(colors[state]));
  return chip;
}

export function link(id, text, click) {
  const colors = color();
  return withoutDrag(Button.new(id)).flex().flex_none().cursor_pointer().rounded(4).underline()
    .border_1().border_color("#00000000").text_size(13).line_height("20px").text_color(colors.muted)
    .hover((s) => s.text_color(colors.foreground)).focus((s) => s.border_color(colors.focusStroke))
    .on_click((_e, cx) => click(cx)).child(text);
}

export function message(top, bottom, { error = false, action = null, kind = "card" } = {}) {
  const colors = color();
  return glassCard(v_flex().gap(4).p(16).rounded(radius(kind)).border_1().border_dashed().border_color(colors.muted)
    .line_height("20px")
    .child(div().font_medium().text_color(error ? colors.blocked : colors.foreground).child(top))
    .child(div().text_color(colors.muted).child(bottom))
    .when(Boolean(action), (el) => el.child(h_flex().pt(8).child(action))), { kind });
}

export function skeleton() {
  const colors = color();
  return v_flex().gap(12).py(4).children([240, 192, 136].map((w, i) =>
    div().h(16).w(w).rounded(4).bg(colors.raised)
      .id(`skeleton-${i}`)
      .loop("opacity", { from: 1, to: 0.45, period: 1400 })));
}

// Options are [value, label] pairs.
export function key(id, options, selected, select, { left = false } = {}) {
  const colors = color();
  const glass = glassEnabled();
  return h_flex().id(id).gap(4).p(4).rounded(radius("button")).bg(glass ? "#00000050" : colors.surface)
    .children(options.map(([value, name]) =>
      withoutDrag(Button.new(`${id}-${value}`))
        .flex().flex_1().items_center().when(left, (el) => el.justify_start()).when(!left, (el) => el.justify_center()).h(28).px(12).rounded(pill(28, 4)).cursor_pointer()
        .text_size(13).line_height("20px").text_color(value === selected ? colors.foreground : colors.muted)
        .when(value === selected, (el) => el.bg(glass ? "#ffffff2e" : colors.selected))
        .border_1().border_color("#00000000")
        .hover((s) => s.text_color(colors.foreground)).focus((s) => s.border_color(colors.focusStroke))
        .on_click((_e, cx) => select(value, cx))
        .child(name)));
}

const ROW = 32;
const LIST_HEIGHT = 280;

/** Overlay one dropdown at a time. Initialize it outside render. */
export class Picker {
  constructor(cx) {
    this.enabled = null;
    this.accent = null;
    this.current = [];
    this.upward = false;
    // Keep the measured bottom edge for keyboard activation too.
    this.bottom = new Map();
    this.width = new Map();
    this.focusHandle = cx.focus_handle();
    this.scroll = ScrollHandle.new();
  }

  close() { this.enabled = null; }

  open(id, options, selected, cx) {
    // Open upward if there is no room below. Before measurement, open downward.
    const height = Math.min(LIST_HEIGHT, options.length * ROW + 10) + 4;
    const quotaWindow = globalThis.window.viewport_size().height / (settings().zoom ?? 1);
    this.upward = this.bottom.has(id) && quotaWindow - this.bottom.get(id) < height;
    this.enabled = id;
    this.current = options;
    this.accent = inList(options, selected) ? selected : options[0]?.[0];
    this.scroll.scroll_to_item(Math.max(0, options.findIndex(([value]) => value === this.accent)));
    cx.notify();
  }

  // Dismiss without changing selection if the value disappeared.
  select(value, select, cx) {
    this.close();
    if (inList(this.current, value)) select(value, cx);
    cx.notify();
  }

  key(e, cx, select) {
    if (e.key === "escape") this.close();
    else if (e.key === "enter") this.select(this.accent, select, cx);
    else {
      const next = moveHighlight(this.current, this.accent, e.key);
      if (next === undefined) return;
      this.accent = next;
      this.scroll.scroll_to_item(this.current.findIndex(([value]) => value === next));
    }
    cx.stop_propagation();
    cx.notify();
  }

  draw(id, name, options, selected, select, { closed = false, empty = t("Select") } = {}) {
    const colors = color();
    const text = options.find(([value]) => value === selected)?.[1] ?? empty;
    const trigger = glassArea(Button.new(id).accessibility_label(`${name}: ${text}`)
      .flex().items_center().gap(8).w_full().h(36).px(12).rounded(radius("space")).border_1().border_color(colors.border)
      .bg(colors.raised).text_size(14).text_color(colors.foreground)
      .when(!closed, (el) => el.cursor_pointer().hover((s) => s.border_color(colors.muted)).focus((s) => s.border_color(colors.focusStroke)))
      .when(closed, (el) => el.disabled(true).opacity(0.45))
      .child(div().flex_1().min_w_0().truncate().child(text))
      .child(icon("down").text_color(colors.muted)));
    const box = v_flex().w_full().min_w_0()
      .on_size_change(({ width }) => this.width.set(id, Math.round(width / (settings().zoom ?? 1))));
    if (closed) return box.child(trigger);
    const enabled = this.enabled === id;
    if (enabled) this.current = options;
    const list = v_flex().id(`${id}-list`).track_focus(this.focusHandle).w(this.width.get(id) ?? 240).max_h(LIST_HEIGHT)
      .overflow_y_scroll().track_scroll(this.scroll).p(4).rounded(radius("dropdown")).border_1().border_color(colors.border).bg(colors.popover)
      .text_size(14).line_height("20px").text_color(colors.foreground)
      .on_key_down((e, cx) => this.key(e, cx, select))
      .children(options.map(([value, label], i) => glassRow(Button.new(`${id}-${i}`)
        .flex().flex_none().items_center().justify_start().w_full().h(ROW).px(8).rounded(radius("row")).cursor_pointer()
        .accessibility_label(value === selected ? t("{name}, selected", { name: label }) : label)
        .border_1().border_color(value === this.accent ? colors.focusStroke : "#00000000")
        .when(value === selected, (el) => el.bg(colors.selected))
        .hover((s) => s.bg(colors.selected))
        .on_click((_e, cx) => this.select(value, select, cx))
        .child(div().min_w_0().truncate().child(label)), value === selected)));
    return box
      .on_mouse_down("left", (e) => { if (e.bounds) this.bottom.set(id, (e.bounds.y + e.bounds.height) / (settings().zoom ?? 1)); })
      .on_key_down((e, cx) => {
        if (this.enabled === id || !["enter", "space", "down"].includes(e.key)) return;
        cx.stop_propagation();
        this.open(id, options, selected, cx);
      })
      .child(Popover.new(`${id}-dropdown`).anchor(this.upward ? "bottom_left" : "top_left")
        .open(enabled).track_focus(this.focusHandle)
        .on_open_change((shouldOpen, cx) => {
          if (shouldOpen) return this.open(id, options, selected, cx);
          if (this.enabled === id) this.close();
          cx.notify();
        })
        .trigger(trigger)
        .content(div().when(this.upward, (el) => el.pb(4)).when(!this.upward, (el) => el.pt(4)).child(list)));
  }
}

// Placeholder for an unfinished screen.
export const emptyScreen = (top, bottom) => div().size_full().child(message(top, bottom));

export function instructionsBox(instructions, file, approve, cancel) {
  const colors = color();
  return glassCard(v_flex().gap(8).p(8).rounded(radius("innerCard")).border_1().border_color(colors.border)
    .child(heading(t("Approve project instructions")))
    .child(div().text_size(13).text_color(colors.muted).child(file))
    .child(v_flex().id("project-instructions").max_h(160).overflow_y_scrollbar()
      .child(div().text_size(13).child(instructions)))
    .child(h_flex().gap(8).flex_wrap()
      .child(button("instructions-approve", t("Approve and start"), approve, { primary: true }))
      .child(button("instructions-cancel", t("Cancel"), cancel))), { kind: "innerCard" });
}
