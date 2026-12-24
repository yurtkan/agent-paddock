import { div } from "gpui-kit";
import { v_flex, h_flex, Input, InputState, Textarea, TextareaState } from "gpui-base";
import { checking, closeOverlay } from "herdr";
import { languageOptions, t } from "../core/language.js";
import { TOOLS, DEFAULT, validateSettings } from "../core/settings.js";
import { readSettings, writeSettings } from "../shared/settings.js";
import { key, heading, button, skeleton, message, glassArea, glassWindow, radius } from "../shared/components.js";
import { projectLabel } from "../shared/project.js";
import { TOOL_TITLE, color } from "../shared/theme.js";

export default class Settings {
  constructor(_view, props) { this.p = props; }

  init(cx) {
    this.instructions = TextareaState.new({ placeholder: t("Extra instructions for agents"), rows: 4 });
    this.roller = ["writer", "reviewer"].map((role) => ({
      role, tool: null, model: InputState.new({ placeholder: t("Default model") }),
    }));
    this.language = "en";
    if (checking()) return;
    cx.spawn(async (cx) => {
      try {
        this.record = await readSettings(this.p.path);
        this.language = this.record.settingsData.language ?? "en";
        this.instructions.set_value(this.record.settingsData.instructions ?? "");
        for (const r of this.roller) {
          const selection = this.record.settingsData[r.role];
          r.tool = selection?.tool ?? null;
          r.model.set_value(selection?.model === DEFAULT ? "" : selection?.model ?? "");
        }
      } catch (e) {
        this.error = e.message;
      }
      cx.notify();
    });
  }

  async save(cx) {
    if (this.busy) return;
    this.busy = true;
    this.error = null;
    cx.notify();
    try {
      const data = { instructions: this.instructions.value(), language: this.language };
      for (const { role, tool, model } of this.roller) {
        if (tool) data[role] = { tool, model: model.value().trim() || DEFAULT };
      }
      await writeSettings(this.p.path, validateSettings(data), this.record.text);
      closeOverlay(this.p.overlay);
    } catch (e) {
      this.error = e.message;
    } finally {
      this.busy = false;
      cx.notify();
    }
  }

  render() {
    const colors = color();
    const space = (input, r = radius("space")) => glassArea(div().px(12).py(4).rounded(r).border_1().border_color(colors.border), r).child(input.w_full());
    return glassWindow(v_flex().size_full().gap(12).p(16).bg(colors.popover).text_color(colors.foreground))
      .child(heading(t("{project} · Settings", { project: projectLabel(this.p.path) })))
      .child(v_flex().id("settings-body").flex_1().min_h(0).overflow_y_scrollbar().gap(12)
        .when(!this.record && !this.error, (el) => el.child(skeleton()))
        .when(Boolean(this.record), (el) => el.children(this.roller.map((r) => v_flex().gap(4)
          .child(div().child(r.role === "writer" ? t("Default writer") : t("Default reviewer")))
          .child(h_flex().gap(8).flex_wrap().children([null, ...TOOLS].map((tool) =>
            button(`settings-${r.role}-${tool}`, TOOL_TITLE[tool] ?? t("Automatic"), (cx) => {
              r.tool = tool;
              r.model.set_value("");
              cx.notify();
            }, { primary: r.tool === tool }))))
          .when(Boolean(r.tool), (el) => el.child(space(Input.new(r.model))))))
          .child(v_flex().gap(4)
            .child(div().child(t("Agent language")))
            .child(div().text_size(13).text_color(colors.muted).child(t("Text Agent Paddock sends to agents in this project")))
            .child(key("settings-agent-language", languageOptions, this.language, (language, cx) => {
              this.language = language;
              cx.notify();
            })))
          .child(div().child(t("Extra instructions for agents")))
          .child(space(Textarea.new(this.instructions).h(88), radius("innerCard"))))
        .when(Boolean(this.error), (el) => el.child(message(t("Project settings"), this.error, { error: true, kind: "innerCard" }))))
      .child(h_flex().gap(8)
        .child(button("settings-save", t("Save"), (cx) => cx.spawn((cx) => this.save(cx)),
          { primary: true, closed: !this.record || this.busy }))
        .child(button("settings-close", t("Close"), () => closeOverlay(this.p.overlay))));
  }
}
