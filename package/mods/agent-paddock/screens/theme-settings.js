// Share the Appearance controls between the two settings overlays.
import { t } from "../core/language.js";
import { createHash } from "crypto";
import * as fs from "fs/promises";
import { div } from "gpui-kit";
import { v_flex, h_flex, Button, Input, InputState, Slider, SliderState, SliderTrack, SliderIndicator, SliderThumb } from "gpui-base";
import { appHome, checking, pickFiles, run, setShared, shared, theme } from "herdr";
import { backgroundWarning, imageExtension, isColorValid, MAX_TRANSPARENCY, themeOverridden, THEMES, DEFAULT_SELECTION, ACCENTS, SURFACES } from "../core/themes.js";
import { key, glassArea, glassRow, button, pill, radius } from "../shared/components.js";
import { selectTheme, themeSelection, THEME_ERROR } from "../shared/project.js";
import { color, THEME_IMAGE_ERROR, THEME_PREVIEW } from "../shared/theme.js";

const STEP = 5;

export class ThemeSettings {
  constructor(cx) {
    this.code = InputState.new({ placeholder: "#rrggbb" });
    this.focusHandle = THEMES.map(() => cx.focus_handle());
    this.glassFocus = cx.focus_handle();
    this.sliderFocus = cx.focus_handle();
    this.slider = SliderState.new({ min: 0, max: MAX_TRANSPARENCY, step: 1, value: themeSelection().transparency });
    // Preview during dragging and write on release.
    this.slider.on("change", (value, cx) => {
      this.dragging = Math.round(value);
      setShared(THEME_PREVIEW, this.dragging);
      cx.notify();
    });
    this.slider.on("release", (value, cx) => this.select({ transparency: Math.round(value) }, cx));
    this.backgroundFocus = cx.focus_handle();
    this.backgroundSlider = SliderState.new({ min: 0, max: 100, step: 1, value: themeSelection().backgroundTransparency });
    // Window transparency requires a layout write. During dragging only the percentage changes.
    this.backgroundSlider.on("change", (value, cx) => {
      this.backgroundDrag = Math.round(value);
      cx.notify();
    });
    this.backgroundSlider.on("release", (value, cx) => this.select({ backgroundTransparency: Math.round(value) }, cx));
    this.code.set_value(themeSelection().accent ?? "");
    this.code.on("submit", (_e, cx) => this.applyCode(cx));
    if (checking()) return;
    // Clear abandoned drag previews.
    setShared(THEME_PREVIEW, null);
    // Refresh the overlay after a layout write updates colors and errors.
    cx.timer.every(500, (cx) => cx.notify());
  }

  /** Focus the selected theme. */
  focusElement() { this.focusHandle[THEMES.findIndex((colors) => colors.id === themeSelection().theme)].focus(); }

  select(change, cx) {
    selectTheme(change);
    this.dragging = null;
    this.backgroundDrag = null;
    setShared(THEME_PREVIEW, null);
    if ("surface" in change) {
      setShared(THEME_IMAGE_ERROR, null);
      this.imageError = null;
    }
    this.error = null;
    if ("accent" in change) this.code.set_value(change.accent ?? "");
    cx.notify();
  }

  applyCode(cx) {
    const accent = this.code.value().trim();
    if (isColorValid(accent)) return this.select({ accent }, cx);
    this.error = t("Color code must be # followed by 6 digits. Example: #8fdccb");
    cx.notify();
  }

  themeRow(option, i, selection) {
    const colors = color();
    const selected = option.id === selection.theme;
    return glassRow(Button.new(`theme-${option.id}`).track_focus(this.focusHandle[i])
      .accessibility_label(selected ? t("{name}, selected", { name: t(option.name) }) : t(option.name))
      .flex().flex_none().items_center().gap(12).h(36).px(8).rounded(radius("row")).cursor_pointer()
      .border_1().border_color("#00000000")
      .when(selected, (el) => el.bg(colors.selected))
      .hover((s) => s.bg(selected ? colors.selected : colors.hover)).focus((s) => s.border_color(colors.focusStroke))
      .on_click((_e, cx) => this.select({ theme: option.id }, cx))
      .child(h_flex().flex_none().gap(4).p(4).rounded(4).bg(option.page).border_1().border_color(colors.border)
        .children([option.selected, option.text, option.accent].map((c) => div().size(12).rounded(2).bg(c))))
      .child(div().flex_1().child(t(option.name)))
      .when(selected, (el) => el.child(div().text_color(colors.accent).child("✓"))), selected);
  }

  point(accent, name, colorCode, selection) {
    const colors = color();
    const selected = selection.accent === accent;
    return Button.new(`accent-${name}`).accessibility_label(selected ? t("{name}, selected", { name }) : name).tooltip(name)
      .flex().flex_none().items_center().justify_center().size(28).rounded(pill(28, 14)).cursor_pointer()
      .border_1().border_color(selected ? colors.foreground : "#00000000")
      .hover((s) => s.bg(colors.hover)).focus((s) => s.border_color(colors.focusStroke))
      .on_click((_e, cx) => this.select({ accent }, cx))
      .child(div().size(18).rounded(pill(18, 9)).bg(colorCode));
  }

  // Arrow keys adjust by five points. Home and End select the limits.
  sliderKey(e, cx, space, max) {
    const value = themeSelection()[space];
    const next = e.key === "left" || e.key === "down" ? value - STEP
      : e.key === "right" || e.key === "up" ? value + STEP
        : e.key === "home" ? 0 : e.key === "end" ? max : null;
    if (next === null) return;
    cx.stop_propagation();
    this.select({ [space]: Math.min(max, Math.max(0, next)) }, cx);
  }

  sliderRow({ identity, name, space, state, focusHandle, max, dragging, enabled }) {
    const colors = color();
    const selected = themeSelection()[space];
    const value = dragging ?? selected;
    // Another window may have changed the selection.
    if (dragging == null && state.value() !== selected) state.set_value(selected);
    const slider = enabled
      ? Slider.new(state).w_full().child(SliderTrack.new(state).flex().items_center().h(24).w_full().cursor_pointer()
        .child(SliderIndicator.new(state).relative().w_full().h(4).rounded(2).bg(colors.track)
          .range_style((fill) => fill.rounded(2).bg(colors.primary))
          .child(SliderThumb.new(state).size(16).rounded(pill(16, 8)).bg(colors.foreground).ml(-8).top(-6))))
      : h_flex().items_center().h(24).w_full().child(div().relative().w_full().h(4).rounded(2).bg(colors.track));
    return h_flex().flex_none().items_center().gap(12).when(!enabled, (el) => el.opacity(0.45))
      .child(div().flex_none().child(name))
      .child(h_flex().id(identity).track_focus(focusHandle).flex_1().min_w_0().px(8).rounded(radius("chip"))
        .border_1().border_color("#00000000").focus((s) => s.border_color(colors.focusStroke))
        .accessibility_label(t(enabled ? "{name} {n}%" : "{name} {n}%, off", { name, n: value }))
        .when(enabled, (el) => el.on_key_down((e, cx) => this.sliderKey(e, cx, space, max)))
        .child(slider))
      .child(div().flex_none().w(36).text_right().text_color(colors.muted).child(t("{n}%", { n: value })));
  }

  glassRows(selection) {
    const colors = color();
    const enabled = selection.glass;
    const glassSwitch = Button.new("theme-glass").track_focus(this.glassFocus).accessibility_label(t(enabled ? "Glass effect, on" : "Glass effect, off"))
      .flex().flex_none().items_center().when(enabled, (el) => el.justify_end()).w(40).h(24).p(2).rounded(pill(24, 12)).cursor_pointer()
      .border_1().border_color(enabled ? "#00000000" : colors.muted).bg(enabled ? colors.primary : colors.surface)
      .focus((s) => s.border_color(colors.foreground))
      .on_click((_e, cx) => this.select({ glass: !enabled }, cx))
      .child(div().size(18).rounded(pill(18, 9)).bg(enabled ? colors.primaryText : colors.muted));
    return [
      h_flex().flex_none().pt(8).items_center().justify_between().gap(12)
        .child(div().child(t("Glass effect"))).child(glassSwitch),
      this.sliderRow({ identity: "theme-transparency", name: t("Transparency"), space: "transparency", state: this.slider,
        focusHandle: this.sliderFocus, max: MAX_TRANSPARENCY, dragging: this.dragging, enabled }),
    ];
  }

  // Copy selected images into the application folder under a content-derived name.
  selectImage(cx) {
    // Finish the copy even if the file picker closes the overlay.
    cx.spawn(async (cx) => {
      try {
        const [source] = await pickFiles({ prompt: t("Choose image") }) ?? [];
        if (!source) return;
        const extension = imageExtension(source);
        if (!extension) throw new Error(t("Choose a PNG, JPEG or WebP file."));
        const data = await fs.readFile(source);
        const path = `backgrounds/agent-paddock-${createHash("sha256").update(data).digest("hex").slice(0, 16)}.${extension}`;
        await fs.mkdir(`${appHome()}/backgrounds`, { recursive: true });
        await fs.writeFile(`${appHome()}/${path}`, data);
        this.select({ surface: "image", image: path }, cx);
      } catch (e) {
        this.imageError = t("Couldn't load the image. {error}", { error: e?.message ?? e });
      }
      cx.notify();
    }, { owner: null });
  }

  // Show desktop opacity or an image picker for the selected background.
  surfaceRows(selection) {
    const colors = color();
    const not = (text, c = colors.muted) => div().flex_none().text_size(13).text_color(c).child(text);
    const rows = [];
    if (selection.surface === "glass") {
      rows.push(this.sliderRow({ identity: "theme-background", name: t("Background transparency"), space: "backgroundTransparency",
        state: this.backgroundSlider, focusHandle: this.backgroundFocus, max: 100, dragging: this.backgroundDrag, enabled: true }));
    }
    if (selection.surface === "image") {
      rows.push(h_flex().flex_none().child(button("theme-image", t("action|Choose image"), (cx) => this.selectImage(cx))));
      if (!selection.image) rows.push(not(t("No image selected, showing Scenery.")));
    }
    const error = this.imageError ?? shared(THEME_IMAGE_ERROR);
    if (error) rows.push(not(error, colors.blocked));
    if (backgroundWarning(selection)) rows.push(not(t("Menu text may be hard to read on a light background."), colors.blocked));
    return rows;
  }

  resetButton() {
    return h_flex().flex_none().child(button("theme-default", t("Reset to default"), (cx) => this.select(DEFAULT_SELECTION, cx)));
  }

  /** The theme overlay pins the reset button to its footer. */
  draw(_cx, { reset = true } = {}) {
    const colors = color();
    const selection = themeSelection();
    const label = (text) => div().pt(8).text_size(13).text_color(colors.muted).child(text);
    // A selected Herdr theme overrides layout colors.
    const overridden = shared("layout") === "agent-paddock" && themeOverridden(theme(), selection);
    return v_flex().flex_none().gap(8)
      .child(v_flex().flex_none().gap(4).children(THEMES.map((x, i) => this.themeRow(x, i, selection))))
      .child(label(t("Accent color")))
      .child(h_flex().flex_none().gap(8).flex_wrap()
        .child(this.point(null, t("Theme color"), THEMES.find((x) => x.id === selection.theme).accent, selection))
        .children(ACCENTS.map(([code, name]) => this.point(code, t(name), code, selection))))
      .child(h_flex().flex_none().gap(8).items_center()
        .child(glassArea(h_flex().flex_1().h(36).px(8).items_center().rounded(radius("space")).border_1().border_color(colors.border).bg(colors.page)
          .child(Input.new(this.code).w_full())))
        .child(button("accent-apply", t("Apply"), (cx) => this.applyCode(cx))))
      .when(Boolean(this.error ?? shared(THEME_ERROR)), (el) => el.child(div().text_size(13).text_color(colors.blocked)
        .child(this.error ?? shared(THEME_ERROR))))
      .children(this.glassRows(selection))
      .child(label(t("Background")))
      .child(key("theme-surface", SURFACES.map(([k, name]) => [k, t(name)]), selection.surface, (surface, cx) => this.select({ surface }, cx)).flex_none())
      .children(this.surfaceRows(selection))
      .when(Boolean(overridden), (el) => el.child(v_flex().flex_none().gap(8).pt(8)
        .child(div().text_size(13).text_color(colors.blocked)
          .child(t("The theme selected in Herdr settings overrides Agent Paddock colors.")))
        .child(h_flex().child(button("theme-herdr", t("Open Herdr settings"), () => run("app.settings", { section: "look" }))))))
      .when(reset, (el) => el.child(this.resetButton()));
  }
}
