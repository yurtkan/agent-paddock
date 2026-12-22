import { m } from "../cekirdek/dil.js";
import { div } from "gpui-kit";
import { Button, v_flex, ScrollHandle } from "gpui-base";
import { checking, closeOverlay, notify, run } from "herdr";
import { etkinMakine, makineAdi, makineSec, makineSimgesi, MAKINE_SATIR_BOYU } from "../ortak/ayarlar.js";
import { camPencere, camSatir, ikon, kose } from "../ortak/parcalar.js";
import { renk } from "../ortak/tema.js";

export default class MakineMenu {
  constructor(_view, props) { this.p = props; }

  init(cx) {
    this.odak = cx.focus_handle();
    this.kaydir = ScrollHandle.new();
    this.secili = Math.max(0, this.p.adlar.indexOf(etkinMakine()));
    if (!checking()) {
      this.odak.focus();
      cx.timer.after(0, (cx) => {
        this.odak.focus();
        this.kaydir.scroll_to_item(this.secili);
        cx.notify();
      });
    }
  }

  sec(eylem) {
    closeOverlay(this.p.overlay);
    try {
      eylem();
    } catch (e) {
      notify({ title: m("Makine işlemi tamamlanamadı"), body: String(e?.message ?? e), level: "error" });
    }
  }

  tus(e, cx, satirlar) {
    if (e.key === "escape") {
      cx.stop_propagation();
      closeOverlay(this.p.overlay);
      return;
    }
    if (e.key === "enter") {
      cx.stop_propagation();
      this.sec(satirlar[this.secili].eylem);
      return;
    }
    if (e.key !== "up" && e.key !== "down") return;
    cx.stop_propagation();
    const n = satirlar.length;
    this.secili = (this.secili + (e.key === "down" ? 1 : n - 1)) % n;
    this.kaydir.scroll_to_item(this.secili);
    cx.notify();
  }

  render() {
    const t = renk();
    const etkin = etkinMakine();
    const satirlar = [
      ...this.p.adlar.map((ad) => ({
        ad: makineAdi(ad), simge: makineSimgesi(ad), etkin: ad === etkin, eylem: () => makineSec(ad),
      })),
      { ad: m("Makine ekle"), simge: "plus", eylem: () => run("mod.open", { name: "machine-add" }) },
      { ad: m("Makineleri yönet"), simge: "gear", eylem: () => run("app.settings", { section: "machines" }) },
    ];
    return camPencere(v_flex().id("makine-menu").track_focus(this.odak).w_full().h(this.p.boy).min_h(0).p(8).rounded(kose("panel"))
      .border_1().border_color(t.border).bg(t.popover).text_color(t.foreground).text_size(13).line_height("20px")
      .on_key_down((e, cx) => this.tus(e, cx, satirlar))
      .child(v_flex().id("makine-listesi").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.kaydir)
        .children(satirlar.map(({ ad, simge, etkin, eylem }, i) =>
          v_flex().flex_none()
            .when(i === this.p.adlar.length, (el) => el.child(div().mx(4).my(4).h(1).bg(t.border)))
            .child(camSatir(Button.new(`makine-${i}`).accessibility_label(etkin ? m("{ad}, seçili", { ad }) : ad)
              .flex().flex_none().items_center().gap(8).h(MAKINE_SATIR_BOYU).px(8).rounded(kose("satir")).cursor_pointer()
              .border_1().border_color("#00000000")
              .selected(Boolean(etkin))
              .when(i === this.secili, (el) => el.bg(t.selected))
              .hover((s) => s.bg(t.hover)).focus((s) => s.border_color(t.odak))
              .on_click(() => this.sec(eylem))
              .child(ikon(simge).text_color(t.muted))
              .child(div().flex_1().min_w_0().truncate().child(ad))
              .when(Boolean(etkin), (el) => el.child(ikon("ok", 14).text_color(t.accent))), i === this.secili))))
        .when(Boolean(this.p.hata), (el) => el.child(div().px(8).text_color(t.blocked).child(this.p.hata)))));
  }
}
