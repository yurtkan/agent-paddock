import { t } from "../core/language.js";
import { div, PathBuilder } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { settings, window as herdrWindow } from "herdr";
import { completedTaskDays, writerCounter } from "../core/usage.js";
import { TOOLS } from "../core/summary.js";
import { weeklyPoints, forecast } from "../core/quota.js";
import { measurementTime, quotaState, limitReached, duration, hasResetPassed } from "../core/duration.js";
import { fillColor, visiblePercent } from "../core/usage-settings.js";
import { usageSettings } from "../shared/settings.js";
import { watchQuota, quotaData } from "../shared/quota-data.js";
import { quotaSubheading, quotaHeading, quotaContent, quotaRecord, quotaNote, criticalText } from "../shared/quota-view.js";
import { BoardAccess } from "../shared/board.js";
import { toolSquare, heading, glassEnabled, glassSection, skeleton, message, pagePadding } from "../shared/components.js";
import { activeScreen, listState, projects, selectedProject } from "../shared/project.js";
import { TOOL_TITLE, METRICS, color } from "../shared/theme.js";

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function weeklyChart(tool, weekly, pastEntries, measurement, now, previous, setting) {
  const colors = color();
  const remaining = setting.show === "remaining";
  const { level } = quotaState(weekly, measurement, now, setting);
  const elapsedNow = hasResetPassed(weekly.reset, now);
  const projection = elapsedNow ? null : forecast(weekly, measurement);
  const last = projection?.forecastPercent ?? null;
  const name = tool.name ?? TOOL_TITLE[tool.id];
  const chartHeading = h_flex().items_center().gap(8)
    .child(toolSquare(tool.id))
    .child(h_flex().flex_wrap().gap(4)
      .child(quotaSubheading(last === null ? name : t("{name}: forecast until reset", { name })))
      .when(last !== null, (el) => el.child(quotaSubheading(t("{n}%", { n: visiblePercent(last, setting.show) }))
        .text_color(level === "critical" ? criticalText(setting) : colors.foreground)))
      .when(previous || elapsedNow, (el) => el.child(quotaNote(t("Old reading")))));
  const body = v_flex().flex_1().min_w_0().gap(8).child(chartHeading);
  const points = Number.isFinite(weekly.reset) ? weeklyPoints(pastEntries, tool.id, weekly, measurement) : [];
  if (points.length < 2 || points.at(-1)[0] !== measurement) return body.child(quotaNote(t("Collecting history")));

  const start = weekly.reset - weekly.windowMinutes * 60_000;
  const upperLimit = Math.max(110, last ?? 0, ...points.map(([, percent]) => percent));
  const x = (time) => `${100 * (time - start) / (weekly.reset - start)}%`;
  // Flip the chart in remaining mode so the limit stays at the bottom.
  const y = (percent) => `${remaining ? 1 + 98 * percent / upperLimit : 99 - 98 * percent / upperLimit}%`;
  const draw = (path, stroke) => window.paint_path(path.build(), stroke).absolute().top(0).left(0).size_full();
  const limit = PathBuilder.stroke(2).dash_array([2, 4]).move_to("0%", y(100)).line_to("100%", y(100));
  const [firstTime, firstPercent] = points[0];
  const actual = PathBuilder.stroke(2).move_to(x(firstTime), y(firstPercent));
  for (const [time, percent] of points.slice(1)) actual.line_to(x(time), y(percent));

  const lineColor = fillColor(setting, level, colors.accent, colors[tool.id]);
  const chart = div().relative().h(144).w_full()
    .accessibility_label(remaining
      ? t("Weekly remaining usage chart. Latest reading: {n}% left. Limit 0%.", { n: visiblePercent(weekly.percent, setting.show) })
      : t("Weekly usage chart. Latest reading {n}%. Limit 100%.", { n: Math.round(weekly.percent) }))
    .child(draw(PathBuilder.stroke(2).move_to("0%", y(0)).line_to("100%", y(0)), colors.track))
    .child(draw(limit, colors.muted)).child(draw(actual, lineColor));
  if (last !== null) {
    chart.child(draw(PathBuilder.stroke(2).dash_array([6, 6])
      .move_to(x(measurement), y(weekly.percent)).line_to(x(weekly.reset), y(last)), lineColor));
  }
  const explanation = last === null ? t("The dotted line marks the limit.")
    : !projection.exceeds ? t("At this pace you won't reach the limit. The dotted line marks it.")
    : projection.completionTime <= now ? t("At this pace the limit may be used up. The dotted line marks it.")
    : t("At this pace you reach the limit in {completedAt}; it resets in {reset}. The dotted line marks the limit.", { completedAt: duration(projection.completionTime - now), reset: duration(weekly.reset - now) });
  return body.child(chart).child(quotaNote(explanation).line_height("20px"));
}

function weeklyForecast(now, column, setting) {
  const data = quotaData();
  const charts = [];
  for (const tool of (data.toolList ?? []).filter((a) => setting.toolList.includes(a.id))) {
    const { record, previous } = quotaRecord(tool, data.error);
    const weekly = record?.windows.find((p) => p.id === "weekly");
    if (!weekly || limitReached(weekly.percent)) continue;
    charts.push(weeklyChart(tool, weekly, data.pastEntries ?? [], measurementTime(record, now), now, previous, setting));
  }
  const el = v_flex().gap(12).child(heading(t("Weekly forecast")));
  if (data.historyError) el.child(quotaNote(data.historyError, true));
  if (!charts.length) {
    if (data.error) return el.child(quotaNote(t("Can't show the forecast. Couldn't read the quota."), true));
    return el.child(quotaNote(data.toolList ? t("No data for a forecast.") : t("Reading quota…")));
  }
  return el.child((column ? h_flex().items_start() : v_flex()).gap(24).children(charts));
}

function description(toolList, row) {
  return h_flex().gap(16).flex_wrap().children(toolList.map((tool) =>
    h_flex().items_center().gap(8).child(toolSquare(tool))
      .child(quotaNote(row ? `${TOOL_TITLE[tool]} ${row[tool]}` : TOOL_TITLE[tool]))));
}

function completedTasks(tasks, now, range) {
  const colors = color();
  const days = completedTaskDays(tasks, now);
  const max = Math.max(...days.map((g) => g.total));
  if (!max) return message(t("No tasks finished this week"), t("Cards count once they reach the Done column."), { kind: "innerCard" });
  const chart = h_flex().gap(range).h(232).w_full().max_w(880).items_end();
  for (const day of days) {
    const name = t(DAY_NAMES[new Date(day.time).getDay()]);
    const column = v_flex().flex_1().min_w_0().gap(4)
      .accessibility_label(t({ one: "{day}, {n} task. {toolList}. No writer {other}.", other: "{day}, {n} tasks. {toolList}. No writer {other}." }, { day: name, n: day.total, toolList: TOOLS.map((a) => `${TOOL_TITLE[a]} ${day.counts[a]}`).join(", "), other: day.other }))
      .child(quotaNote(String(day.total)).line_height("20px").text_center());
    if (day.other) column.child(div().rounded(4).w_full().h(160 * day.other / max).bg(colors.muted));
    for (const tool of [...TOOLS].reverse()) {
      if (day.counts[tool]) column.child(div().rounded(4).w_full().h(160 * day.counts[tool] / max).bg(colors[tool]));
    }
    chart.child(column.child(quotaNote(name).line_height("20px").text_center()));
  }
  return v_flex().gap(8).child(chart).child(h_flex().flex_wrap().gap(16)
    .child(description(TOOLS))
    .when(days.some((g) => g.other), (el) => el.child(h_flex().items_center().gap(8)
      .child(toolSquare(null)).child(quotaNote(t("No writer selected"))))));
}

function projectDistribution(projectList, tasks, column) {
  const colors = color();
  const list = (column ? h_flex().flex_wrap().items_start() : v_flex()).gap(24);
  const counts = new Map(projectList.map((p) => [p.path, writerCounter()]));
  for (const { path, task } of tasks) {
    const tool = task.writer?.tool;
    if (tool) counts.get(path)[tool]++;
  }
  for (const p of projectList) {
    const row = counts.get(p.path);
    const toolList = TOOLS.filter((tool) => row[tool]);
    const total = toolList.reduce((n, tool) => n + row[tool], 0);
    const card = v_flex().gap(8).min_w_0().child(quotaSubheading(p.name));
    if (total) {
      const bar = h_flex().gap(4).h(8);
      for (const tool of toolList) bar.child(div().flex_1().flex_grow(row[tool]).h_full().bg(colors[tool]).rounded(2));
      card.child(bar).child(description(toolList, row));
    } else {
      card.child(quotaNote(t("No tasks with a writer.")));
    }
    list.child(card.when(column, (el) => el.min_w(240).flex_1()));
  }
  return list;
}

const visible = () => herdrWindow()?.visible !== false && activeScreen() === "usage";
const collectProjects = () => {
  const project = selectedProject();
  return project ? [project] : projects();
};

export default class Usage {
  init(cx) {
    watchQuota(cx, "usage");
    this.access = new BoardAccess(() => listState() === "loading" ? null : collectProjects().map((p) => p.path), visible);
  }

  close() { this.access.close(); }

  boardSection(name, content) {
    const { state, tasks, errors } = this.access.read();
    const section = v_flex().gap(12).child(heading(name));
    if (state === "loading") return section.child(skeleton());
    if (state === "error" || listState() === "unavailable") {
      return section.child(message(t("Couldn't read history"), errors.map((h) => h.message).join(" ") || t("Couldn't get the project list."), { error: true, kind: "innerCard" }));
    }
    if (errors.length) section.child(quotaNote(errors.map((h) => h.message).join(" "), true));
    return section.child(content(tasks));
  }

  render(cx) {
    this.access.sync(cx);
    const now = Date.now();
    const setting = usageSettings();
    const glass = glassEnabled();
    return v_flex().id("usage").size_full().overflow_y_scrollbar().gap(glass ? METRICS.edge : 24).p(pagePadding())
      .on_size_change(({ width }, cx) => {
        // Measure responsive breakpoints inside the glass card padding.
        const contentWidth = width / settings().zoom - (glassEnabled() ? 34 : 2 * pagePadding());
        const column = contentWidth >= 832;
        const chartColumn = contentWidth >= 600;
        const dayRange = Math.min(24, Math.max(8, Math.round(contentWidth * 0.02 / 4) * 4));
        if (column === this.column && chartColumn === this.chartColumn && dayRange === this.dayRange) return;
        this.dayRange = dayRange;
        this.column = column;
        this.chartColumn = chartColumn;
        cx.notify();
      })
      // Keep cards from shrinking in a scroll column.
      .child(glassSection(v_flex().flex_none().gap(12).child(quotaHeading("usage", t("Limits used"), now))
        .child(quotaContent(now, false, this.column))))
      .when(setting.forecast, (el) => el.child(glassSection(weeklyForecast(now, this.chartColumn, setting).flex_none())))
      .child(glassSection(this.boardSection(t("Tasks done in the last 7 days"), (tasks) => completedTasks(tasks, now, this.dayRange ?? 24)).flex_none()))
      .child(glassSection(this.boardSection(t("Writers by project"), (tasks) => tasks.length
        ? projectDistribution(collectProjects(), tasks, this.column)
        : message(t("No tasks yet"), t("Appears with the first task."), { kind: "innerCard" })).flex_none()));
  }
}
