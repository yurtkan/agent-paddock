// Tema penceresi: hazır temalar, vurgu rengi, arka plan. Seçim anında uygulanır.
import { div } from "gpui-kit";
import { v_flex, h_flex, Button, Input, InputState } from "gpui-base";
import { checking, run, shared, theme } from "herdr";
import { renkGecerli, temaEzilmis, TEMALAR, VARSAYILAN_SECIM, VURGULAR, ZEMINLER } from "../cekirdek/temalar.js";
import { anahtar, baslik, dugme } from "../ortak/parcalar.js";
import { temaSec, temaSecimi, TEMA_HATA } from "../ortak/proje.js";
import { renk } from "../ortak/tema.js";

export default class TemaMenu {
  constructor(_view, props) { this.p = props; }

  init(cx) {
    this.kod = InputState.new({ placeholder: "#rrggbb" });
    this.odak = TEMALAR.map(() => cx.focus_handle());
    this.kod.set_value(temaSecimi().vurgu ?? "");
    this.kod.on("submit", (_e, cx) => this.koduUygula(cx));
    if (checking()) return;
    cx.timer.after(0, () => this.odak[TEMALAR.findIndex((t) => t.id === temaSecimi().tema)].focus());
    // Renk ve hata düzen yazıldıktan sonra değişir; pencere güncel kalsın.
    cx.timer.every(500, (cx) => cx.notify());
  }

  sec(degisiklik, cx) {
    temaSec(degisiklik);
    this.hata = null;
    if ("vurgu" in degisiklik) this.kod.set_value(degisiklik.vurgu ?? "");
    cx.notify();
  }

  koduUygula(cx) {
    const vurgu = this.kod.value().trim();
    if (renkGecerli(vurgu)) return this.sec({ vurgu }, cx);
    this.hata = "Renk kodu # ile başlayan 6 haneli olmalı. Örnek: #8fdccb";
    cx.notify();
  }

  temaSatiri(tema, i, secim) {
    const t = renk();
    const secili = tema.id === secim.tema;
    return Button.new(`tema-${tema.id}`).track_focus(this.odak[i])
      .accessibility_label(secili ? `${tema.ad}, seçili` : tema.ad)
      .flex().flex_none().items_center().gap(12).h(36).px(8).rounded(8).cursor_pointer()
      .border_1().border_color("#00000000")
      .when(secili, (el) => el.bg(t.selected))
      .hover((s) => s.bg(secili ? t.selected : t.hover)).focus((s) => s.border_color(t.odak))
      .on_click((_e, cx) => this.sec({ tema: tema.id }, cx))
      .child(h_flex().flex_none().gap(4).p(4).rounded(4).bg(tema.sayfa).border_1().border_color(t.border)
        .children([tema.secili, tema.yazi, tema.vurgu].map((c) => div().size(12).rounded(2).bg(c))))
      .child(div().flex_1().child(tema.ad))
      .when(secili, (el) => el.child(div().text_color(t.accent).child("✓")));
  }

  nokta(vurgu, ad, renkKodu, secim) {
    const t = renk();
    const secili = secim.vurgu === vurgu;
    return Button.new(`vurgu-${ad}`).accessibility_label(secili ? `${ad}, seçili` : ad).tooltip(ad)
      .flex().flex_none().items_center().justify_center().size(28).rounded(14).cursor_pointer()
      .border_1().border_color(secili ? t.foreground : "#00000000")
      .hover((s) => s.bg(t.hover)).focus((s) => s.border_color(t.odak))
      .on_click((_e, cx) => this.sec({ vurgu }, cx))
      .child(div().size(18).rounded(9).bg(renkKodu));
  }

  render() {
    const t = renk();
    const secim = temaSecimi();
    const etiket = (metin) => div().pt(8).text_size(13).text_color(t.muted).child(metin);
    // Herdr'ın kendi tema seçimi düzenin renklerini ezer.
    const ezilmis = shared("layout") === "kokpit" && temaEzilmis(theme(), secim);
    return v_flex().w_full().h(this.p.boy).p(12).gap(8).bg(t.popover).text_color(t.foreground).text_size(14).line_height("20px")
      .child(baslik("Tema"))
      .child(v_flex().id("tema-govde").flex_1().min_h(0).overflow_y_scrollbar().gap(8)
        .child(v_flex().flex_none().gap(4).children(TEMALAR.map((x, i) => this.temaSatiri(x, i, secim))))
        .child(etiket("Vurgu rengi"))
        .child(h_flex().flex_none().gap(8).flex_wrap()
          .child(this.nokta(null, "Temanın rengi", TEMALAR.find((x) => x.id === secim.tema).vurgu, secim))
          .children(VURGULAR.map(([kod, ad]) => this.nokta(kod, ad, kod, secim))))
        .child(h_flex().flex_none().gap(8).items_center()
          .child(h_flex().flex_1().h(36).px(8).items_center().rounded(8).border_1().border_color(t.border).bg(t.sayfa)
            .child(Input.new(this.kod).w_full()))
          .child(dugme("vurgu-uygula", "Uygula", (cx) => this.koduUygula(cx))))
        .when(Boolean(this.hata ?? shared(TEMA_HATA)), (el) => el.child(div().text_size(13).text_color(t.blocked)
          .child(this.hata ?? shared(TEMA_HATA))))
        .child(etiket("Arka plan"))
        .child(anahtar("tema-zemin", ZEMINLER, secim.zemin, (zemin, cx) => this.sec({ zemin }, cx)).flex_none())
        .when(Boolean(ezilmis), (el) => el.child(v_flex().flex_none().gap(8).pt(8)
          .child(div().text_size(13).text_color(t.blocked)
            .child("Herdr ayarlarında seçili tema Kokpit renklerinin önüne geçiyor."))
          .child(h_flex().child(dugme("tema-herdr", "Herdr ayarlarını aç", () => run("app.settings", { section: "look" })))))))
      .child(h_flex().flex_none().child(dugme("tema-varsayilan", "Varsayılana dön", (cx) => this.sec(VARSAYILAN_SECIM, cx))));
  }
}
