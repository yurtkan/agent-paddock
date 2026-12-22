// Tema penceresi: hazır temalar, vurgu rengi, arka plan, cam. Seçim anında uygulanır.
import { m } from "../cekirdek/dil.js";
import { v_flex } from "gpui-base";
import { checking } from "herdr";
import { baslik, camPencere } from "../ortak/parcalar.js";
import { renk } from "../ortak/tema.js";
import { TemaAyari } from "./tema-ayari.js";

export default class TemaMenu {
  constructor(_view, props) { this.p = props; }

  init(cx) {
    this.ayar = new TemaAyari(cx);
    if (checking()) return;
    cx.timer.after(0, () => this.ayar.odaklan());
  }

  render(cx) {
    const t = renk();
    return camPencere(v_flex().w_full().h(this.p.boy).p(12).gap(8).bg(t.popover).text_color(t.foreground).text_size(14).line_height("20px")
      .child(baslik(m("Tema")))
      .child(v_flex().id("tema-govde").flex_1().min_h(0).overflow_y_scrollbar()
        .child(this.ayar.ciz(cx, { sifirla: false })))
      .child(this.ayar.sifirlaDugmesi()));
  }
}
