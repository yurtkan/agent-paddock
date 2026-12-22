import { div } from "gpui-kit";
import { h_flex, Button } from "gpui-base";
import { openOverlay, run, window, checking } from "herdr";
import { renk, OLCU } from "../ortak/tema.js";
import { ikon, suruklemesiz } from "../ortak/parcalar.js";
import { EKRANLAR, etkinEkran, seciliProje, projeler, yerelAjanlar } from "../ortak/proje.js";
import Nobet from "./nobet.js";

export default class Ust {
  // Üst çubuk hep açık olduğu için arka plan işleri buradan yürür.
  init(cx) {
    if (checking()) return;
    this.nobet = new Nobet();
    this.nobet.basla(cx);
  }

  menuAc() {
    // Satır 48 px; "Tüm projeler", ayraç, "Yeni proje ekle" ve iç boşluklar.
    const yukseklik = Math.min(480, Math.max(1, projeler().length) * 48 + 48 + 9 + 40 + 18);
    openOverlay({ mod: "kokpit", kind: "popup", at: { x: OLCU.menu + 8, y: OLCU.ust - 4 }, width: 360, height: yukseklik, props: { parca: "proje-menu" } });
  }

  pencereDugmesi(id, ad, komut, simge) {
    const t = renk();
    return suruklemesiz(Button.new(id)).accessibility_label(ad)
      .flex().items_center().justify_center().w(36).h(32).rounded(OLCU.kose).cursor_pointer()
      .border_1().border_color("#00000000")
      .hover((s) => s.bg(t.hover)).focus((s) => s.border_color(t.accent))
      .on_click(() => run(komut))
      .child(simge);
  }

  render(cx) {
    // Tıklanan istek ve space değişimi zamanlayıcıyı beklemesin.
    this.nobet?.ciz(cx);
    const t = renk();
    const secili = seciliProje();
    const baskaBekleyen = secili ? yerelAjanlar().filter((a) => a.status === "blocked" && !secili.spaceler.includes(a.space)).length : 0;
    const ekran = EKRANLAR.find(([k]) => k === etkinEkran()) ?? EKRANLAR[0];
    const w = window();
    return h_flex().size_full().items_center().gap(12).pl(8).pr(16)
      .child(suruklemesiz(Button.new("proje-secici"))
        .flex().items_center().gap(8).h(OLCU.dugme).px(12).rounded(OLCU.kose).flex_none().cursor_pointer()
        .bg(t.camDugme).border_1().border_color(t.border).font_medium().text_color(t.foreground)
        .hover((s) => s.border_color(t.muted)).focus((s) => s.border_color(t.accent))
        .on_click(() => this.menuAc())
        .child(div().max_w(240).truncate().child(secili?.ad ?? "Tüm projeler"))
        .when(baskaBekleyen > 0, (el) => el.child(div().text_size(13).text_color(t.blocked).child(`${baskaBekleyen} başka projede`)))
        .child(ikon("down").text_color(t.muted)))
      .child(div().flex_1().min_w_0().truncate().text_size(20).font_semibold().text_color(t.foreground).child(ekran[1]))
      .when(Boolean(w?.buttons), (el) => el.child(h_flex().gap(4)
        .child(this.pencereDugmesi("kucult", "Küçült", "window.minimize", div().w(12).h(1).bg(t.foreground)))
        .child(this.pencereDugmesi("buyut", w.maximized ? "Geri yükle" : "Büyüt", "window.maximize", div().size(w.maximized ? 8 : 10).border_1().border_color(t.foreground)))
        .child(this.pencereDugmesi("kapat", "Kapat", "window.close", div().text_size(14).text_color(t.foreground).child("✕")))));
  }
}
