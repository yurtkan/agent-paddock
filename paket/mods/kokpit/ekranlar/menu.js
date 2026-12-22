import { div } from "gpui-kit";
import { v_flex, Button } from "gpui-base";
import { window } from "herdr";
import { renk, OLCU } from "../ortak/tema.js";
import { ikon, suruklemesiz } from "../ortak/parcalar.js";
import { EKRANLAR, etkinEkran, ekranaGit, bekleyenler } from "../ortak/proje.js";

export default class Menu {
  constructor(view) { this.view = view; }
  init(cx) { this.odak = EKRANLAR.map(() => cx.focus_handle()); }

  odaklan() { this.odak[Math.max(0, EKRANLAR.findIndex(([k]) => k === etkinEkran()))].focus(); }

  tus(e, cx) {
    const n = EKRANLAR.length;
    let i = this.odak.findIndex((h) => h.is_focused());
    if (i < 0) i = EKRANLAR.findIndex(([k]) => k === etkinEkran());
    if (e.key === "down") i = (i + 1) % n;
    else if (e.key === "up") i = (i + n - 1) % n;
    else if (e.key === "home") i = 0;
    else if (e.key === "end") i = n - 1;
    else return;
    cx.stop_propagation();
    this.odak[i].focus();
    ekranaGit(EKRANLAR[i][0]);
    cx.notify();
  }

  render() {
    const t = renk();
    const etkin = etkinEkran();
    const bekleyen = bekleyenler().length;
    // macOS pencere düğmeleri menünün üstüne biner.
    const ust = window()?.platform === "macos" ? 56 : 16;
    return v_flex().id("menu").size_full().pt(ust).px(12).pb(12).gap(4)
      .on_key_down((e, cx) => this.tus(e, cx))
      .children(EKRANLAR.map(([kimlik, ad, simge], i) =>
        suruklemesiz(Button.new(`menu-${kimlik}`))
          .track_focus(this.odak[i])
          .tab_index(i + 1)
          .accessibility_label(kimlik === "genel" && bekleyen ? `${ad}, ${bekleyen} bekleyen` : ad)
          .flex().items_center().gap(12).h(40).px(12).rounded(OLCU.kose).cursor_pointer()
          .border_1().border_color("#00000000")
          .text_color(kimlik === etkin ? t.foreground : t.muted)
          .when(kimlik === etkin, (el) => el.bg(t.camSecili).font_medium())
          .hover((s) => s.text_color(t.foreground).bg(kimlik === etkin ? t.camSecili : t.hover))
          .focus((s) => s.border_color(t.accent))
          .on_click(() => ekranaGit(kimlik))
          .child(ikon(simge, 18).text_color(kimlik === etkin ? t.foreground : t.muted))
          .child(div().flex_1().child(ad))
          .when(kimlik === "genel" && bekleyen > 0, (el) => el.child(
            div().min_w(20).h(20).px(4).flex().items_center().justify_center().rounded(8)
              .bg(t.blocked).text_color(t.blockbg).text_size(12).font_semibold().child(String(bekleyen))))));
  }
}
