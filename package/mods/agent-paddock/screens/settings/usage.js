// Usage display options and preview.
import { t } from "../../core/language.js";
import { div } from "gpui-kit";
import { v_flex, h_flex, Button, Input, InputState } from "gpui-base";
import { changeThreshold, USAGE_DEFAULT } from "../../core/usage-settings.js";
import { TOOLS } from "../../core/summary.js";
import { isColorValid } from "../../core/themes.js";
import { usageSettings, writeUsageSettings } from "../../shared/settings.js";
import { ringGroup, quotaNote, quotaLimit } from "../../shared/quota-view.js";
import { toolSquare, button, glassArea, glassCard, pill, radius } from "../../shared/components.js";
import { TOOL_TITLE, color } from "../../shared/theme.js";
import { selection } from "./basic.js";

const READY = [["#eec27a", "Yellow"], ["#ff8f7d", "Coral"], ["#8fdccb", "Mint"], ["#7db4ef", "Blue"], ["#d3b6ee", "Lilac"]];
const COLORS = [["normal", "Normal"], ["caution", "Caution"], ["critical", "Critical"]];
const KEYS = [["paceWarning", "Pace warning"], ["elapsedLine", "Elapsed time line"], ["forecast", "Weekly forecast"],
  ["reset", "Reset time"]];

export class UsageTab {
  constructor(_cx) {
    this.codes = {};
    this.error = null;
    const { colors } = usageSettings();
    for (const [space] of COLORS) {
      const code = InputState.new({ placeholder: "#rrggbb" });
      code.set_value(colors[space] ?? "");
      // Save a color as soon as its code is valid.
      code.on("change", (_e, cx) => {
        const value = code.value().trim();
        if (!isColorValid(value)) return;
        this.error = null;
        this.writeColor(space, value);
        cx.notify();
      });
      code.on("submit", (_e, cx) => {
        if (isColorValid(code.value().trim())) return;
        this.error = t("Color code must be # followed by 6 digits. Example: #8fdccb");
        cx.notify();
      });
      this.codes[space] = code;
    }
  }

  writeColor(space, value) {
    writeUsageSettings({ colors: { ...usageSettings().colors, [space]: value } });
  }

  selectColor(space, value, cx) {
    this.error = null;
    this.writeColor(space, value);
    this.codes[space].set_value(value ?? "");
    cx.notify();
  }

  defaultColors(cx) {
    this.error = null;
    writeUsageSettings({ colors: { ...USAGE_DEFAULT.colors } });
    for (const [space] of COLORS) this.codes[space].set_value(USAGE_DEFAULT.colors[space] ?? "");
    cx.notify();
  }

  // Show an example at each warning level, with resets near enough to isolate the threshold warnings.
  preview(setting) {
    const colors = color();
    const now = Date.now();
    const examples = [["claude", 40], ["codex", setting.caution + 2], ["agy", Math.min(100, setting.critical + 2)]];
    const box = glassCard(v_flex().flex_none().gap(4).p(12).rounded(radius("innerCard")).bg(colors.page).border_1().border_color(colors.border), { kind: "innerCard" })
      .child(quotaNote(t("Preview")));
    const quotaWindow = (percent) => ({ id: "five-hour", percent, windowMinutes: 300, reset: now + 10 * 60_000 });
    if (setting.format === "ring") {
      return box.child(ringGroup(examples.map(([tool, percent]) => ({ quotaWindow: quotaWindow(percent), tool, name: TOOL_TITLE[tool] })),
        now, now, true, setting));
    }
    return box.children(examples.map(([tool, percent]) => h_flex().items_start().gap(8)
      .child(div().h(24).flex().items_center().child(toolSquare(tool)))
      .child(quotaLimit(quotaWindow(percent), now, now, true, tool, setting).flex_1().min_w_0())));
  }

  optionButton(id, label, selected, click) {
    const colors = color();
    return Button.new(id).accessibility_label(selected ? t("{name}, selected", { name: label }) : label).tooltip(label)
      .flex().flex_none().items_center().justify_center().size(28).rounded(pill(28, 14)).cursor_pointer()
      .border_1().border_color(selected ? colors.foreground : "#00000000")
      .hover((s) => s.bg(colors.hover)).focus((s) => s.border_color(colors.focusStroke))
      .on_click((_e, cx) => click(cx));
  }

  colorRow(space, name, setting) {
    const colors = color();
    const selected = setting.colors[space];
    const ready = space === "normal" ? [[null, "Theme color"], ...READY] : READY;
    return h_flex().flex_none().gap(4).items_center().flex_wrap()
      .child(div().w(56).flex_none().text_size(13).child(t(name)))
      .children(ready.map(([code, label], i) => this.optionButton(`usage-color-${space}-${i}`, `${t(name)}: ${t(label)}`,
        selected === code, (cx) => this.selectColor(space, code, cx))
        .child(div().size(18).rounded(pill(18, 9)).bg(code ?? colors.accent))))
      .child(glassArea(h_flex().w(104).h(32).px(8).items_center().rounded(pill(32)).border_1().border_color(colors.border).bg(colors.page), pill(32))
        .child(Input.new(this.codes[space]).w_full()));
  }

  thresholdRow(space, name, setting) {
    const change = (direction) => (cx) => {
      writeUsageSettings(changeThreshold(usageSettings(), space, direction));
      cx.notify();
    };
    return h_flex().flex_none().gap(8).items_center()
      .child(div().w(120).flex_none().text_size(13).child(t(name)))
      .child(button(`usage-${space}-decrease`, "−", change(-1)).accessibility_label(t("Decrease {name}", { name: t(name) })))
      .child(div().w(48).text_center().font_semibold().child(t("{n}%", { n: setting[space] })))
      .child(button(`usage-${space}-increase`, "+", change(1)).accessibility_label(t("Increase {name}", { name: t(name) })));
  }

  draw(_cx) {
    const colors = color();
    const setting = usageSettings();
    const select = (space, name, options) => selection(`usage-${space}`, name, options, setting[space],
      (value) => writeUsageSettings({ [space]: value }));
    const label = (text) => div().flex_none().text_size(13).text_color(colors.muted).child(text);
    return v_flex().flex_none().gap(12)
      .child(this.preview(setting))
      .child(select("show", t("Shown value"), [["used", t("Used")], ["remaining", t("Remaining")]]))
      .child(select("format", t("Style"), [["bar", t("Bar")], ["ring", t("Ring")], ["number", t("Number")]]))
      .child(select("coloring", t("Coloring"), [["state", t("By status")], ["tool", t("By tool")], ["single", t("Single color")]]))
      .child(label(setting.coloring === "single" ? t("The fill uses the Normal color at every level.")
        : setting.coloring === "tool" ? t("The fill uses the tool color and switches to the warning color at caution and critical.")
        : t("The fill takes the color of the level.")))
      .child(label(t("Colors")))
      .children(COLORS.map(([space, name]) => this.colorRow(space, name, setting)))
      .when(Boolean(this.error), (el) => el.child(div().flex_none().text_size(13).text_color(colors.blocked).child(this.error)))
      .child(h_flex().flex_none().child(button("usage-color-default", t("Reset to default"), (cx) => this.defaultColors(cx))))
      .child(label(t("Thresholds (percent used)")))
      .child(this.thresholdRow("caution", "Caution at", setting))
      .child(this.thresholdRow("critical", "Critical at", setting))
      .children(KEYS.map(([space, name]) => selection(`usage-${space}`, t(name), [["open", t("setting|On")], ["closed", t("Off")]],
        setting[space] ? "open" : "closed", (value) => writeUsageSettings({ [space]: value === "open" }))))
      .child(label(t("Tools shown")))
      .child(h_flex().flex_none().gap(8).flex_wrap().children(TOOLS.map((tool) => {
        const isOpen = setting.toolList.includes(tool);
        return button(`usage-tool-${tool}`, `${isOpen ? "✓ " : ""}${TOOL_TITLE[tool]}`, (cx) => {
          const previous = usageSettings().toolList;
          writeUsageSettings({ toolList: isOpen ? previous.filter((a) => a !== tool) : [...previous, tool] });
          cx.notify();
        }).accessibility_label(t(isOpen ? "{tool}, shown" : "{tool}, hidden", { tool: TOOL_TITLE[tool] }));
      })));
  }
}
