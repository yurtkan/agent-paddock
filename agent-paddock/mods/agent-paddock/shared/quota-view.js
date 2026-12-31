import { t } from "../core/language.js";
import { div, PathBuilder } from "gpui-kit";
import { Button, h_flex, v_flex } from "gpui-base";
import { elapsedPercent } from "../core/quota.js";
import { fillColor, visiblePercent, ringPoints, ringPoint } from "../core/usage-settings.js";
import { contrast } from "../core/themes.js";
import { usageSettings } from "./settings.js";
import { quotaState, usageResetText, measurementAge, measurementTime, limitReached, timeAgo, hasResetPassed } from "../core/duration.js";
import { quotaLoading, quotaData, refreshQuota } from "./quota-data.js";
import { toolSquare, heading, pill, icon, message } from "./components.js";
import { TOOL_TITLE, QUOTA_TITLE, color } from "./theme.js";

export function quotaNote(text, warning = false) {
  const colors = color();
  return div().text_size(13).text_color(warning ? colors.blocked : colors.muted).child(text);
}

export const quotaSubheading = (text) => div().text_size(14).line_height("20px").font_medium()
  .text_color(color().foreground).child(text);

// Reverse the fill and time marker in remaining mode.
const convert = (value, setting) => (Number.isFinite(value) && setting.show === "remaining" ? 100 - value : value);

function bar(percent, colorFill, mark) {
  const colors = color();
  const ratio = (value) => `${Math.min(100, Math.max(0, value))}%`;
  return div().relative().h(8).flex_1().min_w_0().rounded(4).bg(colors.track)
    .when(Number.isFinite(percent), (el) => el.child(div().h_full().w(ratio(percent)).rounded(4).bg(colorFill)))
    .when(Number.isFinite(mark), (el) => el.child(div().absolute().top(-4).left(ratio(mark))
      .w(2).h(16).rounded(1).bg(colors.foreground)));
}

const RING_SIZE = 64;

// A radius of 45 leaves room for the 6 px stroke.
function ring(percent, colorFill, mark) {
  const colors = color();
  const percentBased = ([x, y]) => [`${x}%`, `${y}%`];
  const draw = (points, thickness, c) => {
    const path = PathBuilder.stroke(thickness).move_to(...percentBased(points[0]));
    for (const point of points.slice(1)) path.line_to(...percentBased(point));
    return window.paint_path(path.build(), c).absolute().top(0).left(0).size_full();
  };
  const full = Number.isFinite(percent) ? ringPoints(percent, 45) : [];
  const box = div().relative().size(RING_SIZE).flex_none().child(draw(ringPoints(100, 45), 6, colors.track));
  if (full.length) box.child(draw(full, 6, colorFill));
  if (Number.isFinite(mark)) {
    box.child(draw([ringPoint(mark / 100, 37), ringPoint(mark / 100, 50)], 2, colors.foreground));
  }
  return box;
}

/** Put the limit rings side by side and allow detail text the full width below. */
export function ringGroup(inputs, measurement, now, short, setting = usageSettings()) {
  const colors = color();
  const rings = h_flex().gap(16).flex_wrap().items_start();
  const notes = v_flex().min_w_0();
  for (const { quotaWindow, tool, name = t(quotaWindow.id === "weekly" ? "Week" : "5 h") } of inputs) {
    const { elapsedNow, full, notice, level } = quotaState(quotaWindow, measurement, now, setting);
    const fill = elapsedNow ? colors.muted : fillColor(setting, level, colors.accent, colors[tool]);
    const number = visiblePercent(quotaWindow.percent, setting.show);
    const elapsed = !setting.elapsedLine || elapsedNow || full ? null : elapsedPercent(quotaWindow, now);
    rings.child(v_flex().flex_none().items_center().gap(4)
      .accessibility_label(number === null ? t("{name}: unknown", { name })
        : t(setting.show === "remaining" ? "{name}: {n}% remaining" : "{name}: {n}% used", { name, n: number }))
      .child(div().relative().size(RING_SIZE)
        .child(ring(convert(quotaWindow.percent, setting), fill, convert(elapsed, setting)))
        .child(div().absolute().top(0).left(0).size_full().flex().items_center().justify_center()
          .font_semibold().text_size(15).line_height("20px")
          .text_color(elapsedNow ? colors.muted : level === "critical" ? criticalText(setting) : colors.foreground)
          .child(number === null ? "—" : t("{n}%", { n: number }))))
      .child(quotaNote(name).line_height("20px")));
    const not = short ? [notice] : [full && !elapsedNow ? t("Limit reached.") : null,
      setting.reset ? usageResetText(quotaWindow.reset, now) : null];
    const text = not.filter(Boolean).join(" ");
    if (text) notes.child(quotaNote(`${name}: ${text}`).line_height("20px"));
  }
  return v_flex().flex_none().w_full().gap(4).child(rings).child(notes);
}

// Keep the default foreground when the critical color lacks contrast.
export function criticalText(setting) {
  const colors = color();
  return contrast(setting.colors.critical, colors.surface) >= 4.5 ? setting.colors.critical : colors.foreground;
}

function quotaRow(setting, name, percent, fill, width, { level = "normal", mark, previous = false, duration = false } = {}) {
  const colors = color();
  const number = visiblePercent(percent, setting.show);
  const visible = convert(percent, setting);
  const line = convert(mark, setting);
  return h_flex().h(width === 44 ? 24 : 20).items_center().gap(12)
    .accessibility_label(number === null ? t("{name}: unknown", { name })
      : t(setting.show === "remaining" ? "{name}: {n}% remaining" : duration ? "{name}: {n}% elapsed" : "{name}: {n}% used", { name, n: number }))
    .child(quotaNote(name).w(width).flex_none())
    .child(setting.format === "number" ? div().flex_1().min_w_0() : bar(visible, fill, line))
    .child(div().w(40).flex_none().text_right().font_semibold().text_size(13)
      .text_color(previous ? colors.muted : level === "critical" ? criticalText(setting) : colors.foreground)
      .child(number === null ? "—" : t("{n}%", { n: number })));
}

export function quotaLimit(quotaWindow, measurement, now, short, tool, setting = usageSettings()) {
  const colors = color();
  const { elapsedNow, full, notice, level } = quotaState(quotaWindow, measurement, now, setting);
  const fill = elapsedNow ? colors.muted : fillColor(setting, level, colors.accent, colors[tool]);
  const elapsed = elapsedPercent(quotaWindow, now);
  if (!short) {
    return v_flex().gap(4).flex_none()
      .child(quotaSubheading(t(QUOTA_TITLE[quotaWindow.id])).text_size(13))
      .when(setting.elapsedLine, (el) => el.child(quotaRow(setting, t(setting.show === "remaining" ? "Time left" : "Elapsed"),
        elapsed, colors.muted, 80, { duration: true })))
      .child(quotaRow(setting, t("Quota"), quotaWindow.percent, fill, 80, { level, previous: elapsedNow }))
      .child(h_flex().gap(4).flex_wrap()
        .when(full && !elapsedNow, (el) => el.child(quotaNote(t("Limit reached.")).line_height("20px")))
        .when(setting.reset, (el) => el.child(quotaNote(usageResetText(quotaWindow.reset, now)).line_height("20px"))));
  }
  return v_flex().flex_none()
    .child(quotaRow(setting, t(quotaWindow.id === "weekly" ? "Week" : "5 h"), quotaWindow.percent,
      fill, 44, { level, mark: !setting.elapsedLine || elapsedNow || full ? null : elapsed, previous: elapsedNow }))
    .when(Boolean(notice), (el) => el.child(quotaNote(notice).pl(56).line_height("20px")));
}

export function quotaHeading(screen, name, now = Date.now()) {
  const colors = color();
  const closed = quotaLoading();
  const refresh = () => refreshQuota(screen, true);
  const measurements = (quotaData().toolList ?? []).flatMap((tool) => {
    const time = tool.lastGood?.dataTime;
    const age = measurementAge(time, now, null);
    return age ? [`${tool.name ?? TOOL_TITLE[tool.id]}: ${age}`] : [];
  });
  const tooltip = [t("Refresh"), ...measurements].join(" · ");
  const review = Button.new("quota-refresh").w(24).h(screen === "usage" ? 20 : 24).flex_none().flex().items_center().justify_center().rounded(pill(24, 4))
    .accessibility_label(t("Refresh")).tooltip(tooltip).text_color(colors.foreground).disabled(closed)
    .when(closed, (el) => el.opacity(0.45))
    .when(!closed, (el) => el.cursor_pointer().hover((s) => s.bg(colors.hover)).focus((s) => s.bg(colors.selected)))
    .on_click(refresh).child(icon("refresh", 14));
  return h_flex().flex_none().items_center().justify_between().gap(8)
    .child(heading(usageSettings().show === "remaining" ? t("Remaining usage") : name))
    .child(review);
}

export function quotaRecord(tool, error) {
  return {
    previous: Boolean(error || tool.state === "error"),
    record: tool.state === "ok" || tool.state === "error" ? tool.lastGood : null,
  };
}

export function quotaContent(now, short, column = false) {
  const data = quotaData();
  const colors = color();
  const body = v_flex().gap(16);
  if (data.error) body.child(message(t("Could not read quota"), data.error, { error: true }));
  if (!data.toolList) {
    if (!data.error) body.child(quotaNote(t("Reading quota…")));
    return body;
  }
  if (!data.toolList.length) {
    return body.child(message(t("No usage data"), t("Run a tool, then press Refresh.")));
  }
  const setting = usageSettings();
  const toolList = data.toolList.filter((tool) => setting.toolList.includes(tool.id));
  if (!toolList.length) {
    return body.child(message(t("No tools to show"), t("Choose a tool in the Usage tab of Paddock settings.")));
  }

  const list = (column ? h_flex().items_start() : v_flex()).gap(short ? 16 : 24);
  for (const tool of toolList) {
    const { previous, record: dataRecord } = quotaRecord(tool, data.error);
    const age = measurementAge(dataRecord?.dataTime, now);
    const card = v_flex().gap(4).min_w_0()
      .when(column, (el) => el.flex_1())
      .child(h_flex().items_center().gap(8).flex_wrap()
        .child(toolSquare(tool.id)).child(quotaSubheading(tool.name ?? TOOL_TITLE[tool.id]))
        .when(Boolean(age), (el) => el.child(quotaNote(age).text_size(12).line_height("16px"))));
    if (tool.state === "error") {
      card.child(quotaNote(t(tool.message ?? "Could not read quota. Press Refresh."), true));
    }
    if (dataRecord) {
      const measurement = measurementTime(dataRecord, now);
      if (setting.format === "ring") {
        card.child(ringGroup(dataRecord.windows.map((quotaWindow) => ({ quotaWindow, tool: tool.id })),
          measurement, now, short, setting));
      } else dataRecord.windows.forEach((quotaWindow, i) => {
        const limit = quotaLimit(quotaWindow, measurement, now, short, tool.id, setting);
        card.child(limit.when(!short && i > 0, (el) => el.mt(12)));
      });
      if (!short) card.pb(16);
      if (previous) card.child(quotaNote(t("Last successful read {duration}.", { duration: timeAgo(dataRecord.readAt, now) })));
    } else if (tool.state !== "error") {
      card.child(quotaNote(tool.installed === false ? t("{name} is not installed.", { name: tool.name })
        : t(tool.message ?? "No usage data. Run the tool, then press Refresh.")));
    }
    list.child(card);
  }
  body.child(list);
  if ((short || setting.format === "ring") && setting.elapsedLine && setting.format !== "number" && toolList.some((tool) => quotaRecord(tool, data.error).record?.windows.some((p) =>
    !limitReached(p.percent) && Number.isFinite(p.reset) && !hasResetPassed(p.reset, now)))) {
    body.child(h_flex().items_center().gap(8)
      .child(div().w(2).h(12).bg(colors.foreground)).child(quotaNote(t(setting.show === "remaining" ? "The line shows time left" : "The line shows elapsed time"))));
  }
  return body;
}
