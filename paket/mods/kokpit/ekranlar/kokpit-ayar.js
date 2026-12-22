// Kokpit ayarları. Her değişiklik anında kaydedilir.
import { div } from "gpui-kit";
import { v_flex, h_flex, Button } from "gpui-base";
import { closeOverlay } from "herdr";
import { ayarAc, kokpitAyar, kokpitAyarYaz } from "../ortak/ayarlar.js";
import { anahtar, baslik, dugme } from "../ortak/parcalar.js";
import { projeler } from "../ortak/proje.js";
import { renk } from "../ortak/tema.js";

export default class KokpitAyar {
  constructor(_view, props) { this.p = props; }

  render() {
    const t = renk();
    const ayar = kokpitAyar();
    const secim = (id, ad, secenekler, secili, yaz) => v_flex().flex_none().gap(4)
      .child(div().text_size(13).text_color(t.muted).child(ad))
      .child(anahtar(id, secenekler, secili, (deger, cx) => {
        yaz(deger);
        cx.notify();
      }));
    const liste = projeler();
    return v_flex().size_full().gap(12).p(16).bg(t.popover).text_color(t.foreground).text_size(14).line_height("20px")
      .child(baslik("Kokpit ayarları"))
      .child(v_flex().id("kokpit-ayar-govde").flex_1().min_h(0).overflow_y_scrollbar().gap(12)
        .child(secim("ayar-acilis", "Açılışta", [["son", "Son ekran"], ["genel", "Genel bakış"]], ayar.acilis,
          (acilis) => kokpitAyarYaz({ acilis })))
        .child(secim("ayar-bildirim", "Bildirim kartları", [["goster", "Göster"], ["gizle", "Gösterme"]], ayar.bildirim ? "goster" : "gizle",
          (deger) => kokpitAyarYaz({ bildirim: deger === "goster" })))
        .child(secim("ayar-hareket", "Ofis hareketleri", [["acik", "Açık"], ["kapali", "Kapalı"]], ayar.ofisHareket ? "acik" : "kapali",
          (deger) => kokpitAyarYaz({ ofisHareket: deger === "acik" })))
        .child(v_flex().flex_none().gap(4)
          .child(div().text_size(13).text_color(t.muted).child("Projeler"))
          .children(liste.map((p, i) => Button.new(`ayar-proje-${i}`).accessibility_label(`${p.ad} proje ayarları`)
            .flex().flex_none().items_center().gap(12).h(36).px(8).rounded(8).cursor_pointer()
            .border_1().border_color("#00000000")
            .hover((s) => s.bg(t.hover)).focus((s) => s.border_color(t.odak))
            // Proje penceresi bunun üstünde kalmasın diye önce bu kapanır.
            .on_click(() => {
              closeOverlay(this.p.overlay);
              ayarAc(p.yol);
            })
            .child(div().flex_1().min_w_0().truncate().child(p.ad))
            .child(div().text_size(13).text_color(t.muted).child("Proje ayarları"))))
          .when(!liste.length, (el) => el.child(div().text_size(13).text_color(t.muted).child("Henüz proje yok.")))))
      .child(h_flex().flex_none().child(dugme("kokpit-ayar-kapat", "Kapat", () => closeOverlay(this.p.overlay))));
  }
}
