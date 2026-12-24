// Single-choice Paddock settings.
import { languageLabel, languageOptions, setLanguage, t } from "../../core/language.js";
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { paddockSettings, writePaddockSettings } from "../../shared/settings.js";
import { key } from "../../shared/components.js";
import { color } from "../../shared/theme.js";

export const selection = (id, name, options, selected, write) => v_flex().flex_none().gap(4)
  .child(div().text_size(13).text_color(color().muted).child(name))
  .child(key(id, options, selected, (value, cx) => {
    write(value);
    cx.notify();
  }));

export class OverviewTab {
  draw() {
    // Show each language by its native name.
    return v_flex().flex_none().gap(12)
      .child(selection("settings-language", languageLabel, languageOptions, paddockSettings().language, (language) => {
        writePaddockSettings({ language });
        setLanguage(language);
      }))
      .child(selection("settings-startup", t("On startup"), [["last", t("Last screen")], ["overview", t("Overview")]], paddockSettings().startup,
        (startup) => writePaddockSettings({ startup })));
  }
}

export class NotificationTab {
  draw() {
    return selection("settings-notification", t("Notification cards"), [["show", t("Show")], ["hide", t("Hide")]],
      paddockSettings().notification ? "show" : "hide", (value) => writePaddockSettings({ notification: value === "show" }));
  }
}

export class OfficeTab {
  draw() {
    return selection("settings-animation", t("Office animations"), [["on", t("setting|On")], ["off", t("Off")]],
      paddockSettings().officeMotion ? "on" : "off", (value) => writePaddockSettings({ officeMotion: value === "on" }));
  }
}
