// Open settings for an individual project.
import { t } from "../../core/language.js";
import { glassRow, radius } from "../../shared/components.js";
import { div } from "gpui-kit";
import { v_flex, Button } from "gpui-base";
import { closeOverlay } from "herdr";
import { openSettings } from "../../shared/settings.js";
import { projects } from "../../shared/project.js";
import { color } from "../../shared/theme.js";

export class ProjectsTab {
  constructor(_cx, props) { this.p = props; }

  draw() {
    const colors = color();
    const list = projects();
    return v_flex().flex_none().gap(4)
      .child(div().text_size(13).text_color(colors.muted).child(t("Projects")))
      .children(list.map((p, i) => glassRow(Button.new(`settings-project-${i}`).accessibility_label(t("{name} project settings", { name: p.name }))
        .flex().flex_none().items_center().gap(12).h(36).px(8).rounded(radius("row")).cursor_pointer()
        .border_1().border_color("#00000000")
        .hover((s) => s.bg(colors.hover)).focus((s) => s.border_color(colors.focusStroke))
        // Close this overlay before opening the project settings.
        .on_click(() => {
          closeOverlay(this.p.overlay);
          openSettings(p.path);
        })
        .child(div().flex_1().min_w_0().truncate().child(p.name))
        .child(div().text_size(13).text_color(colors.muted).child(t("Project settings"))))))
      .when(!list.length, (el) => el.child(div().text_size(13).text_color(colors.muted).child(t("No projects yet."))));
  }
}
