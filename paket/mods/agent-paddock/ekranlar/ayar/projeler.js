// Paddock ayarlarının Projeler sekmesi: her projeden kendi ayarına geçilir.
import { m } from "../../cekirdek/dil.js";
import { camSatir, kose } from "../../ortak/parcalar.js";
import { div } from "gpui-kit";
import { v_flex, Button } from "gpui-base";
import { closeOverlay } from "herdr";
import { ayarAc } from "../../ortak/ayarlar.js";
import { projeler } from "../../ortak/proje.js";
import { renk } from "../../ortak/tema.js";

export class ProjelerSekmesi {
  constructor(_cx, props) { this.p = props; }

  ciz() {
    const t = renk();
    const liste = projeler();
    return v_flex().flex_none().gap(4)
      .child(div().text_size(13).text_color(t.muted).child(m("Projeler")))
      .children(liste.map((p, i) => camSatir(Button.new(`ayar-proje-${i}`).accessibility_label(m("{ad} proje ayarları", { ad: p.ad }))
        .flex().flex_none().items_center().gap(12).h(36).px(8).rounded(kose("dugme")).cursor_pointer()
        .border_1().border_color("#00000000")
        .hover((s) => s.bg(t.hover)).focus((s) => s.border_color(t.odak))
        // Proje penceresi bunun üstünde kalmasın diye önce bu kapanır.
        .on_click(() => {
          closeOverlay(this.p.overlay);
          ayarAc(p.yol);
        })
        .child(div().flex_1().min_w_0().truncate().child(p.ad))
        .child(div().text_size(13).text_color(t.muted).child(m("Proje ayarları"))))))
      .when(!liste.length, (el) => el.child(div().text_size(13).text_color(t.muted).child(m("Henüz proje yok."))));
  }
}
