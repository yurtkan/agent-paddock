// Ajanı çalışan sekme ya da bölmeyi kapatmadan önce sorar (props: metin, sekme, pane).
import { m } from "../cekirdek/dil.js";
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { props, closeOverlay } from "herdr";
import { renk } from "../ortak/tema.js";
import { hemenKapat } from "../ortak/kapat.js";
import { dugme, baslik, camPencere } from "../ortak/parcalar.js";

export default class Onay {
  render() {
    const t = renk();
    const p = props();
    return camPencere(v_flex().id("onay").size_full().p(16).gap(16).bg(t.popover).text_size(14))
      .child(baslik(p.pane ? m("Bölme kapatılsın mı?") : m("Sekme kapatılsın mı?")))
      .child(div().flex_1().text_color(t.muted).child(p.metin))
      .child(h_flex().flex_none().justify_end().gap(8)
        .child(dugme("onay-vazgec", m("Vazgeç"), () => closeOverlay(p.overlay)))
        .child(dugme("onay-kapat", m("Kapat"), () => {
          closeOverlay(p.overlay);
          hemenKapat(p);
        }, { birincil: true })));
  }
}
