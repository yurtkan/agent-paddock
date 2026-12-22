// Bölünmüş görünümde alttaki terminalin başlığı: ad, durum, "Tam ekran aç".
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { checking, focused, window } from "herdr";
import { ajanAdi, aracKaresi, dugme, durumNoktasi } from "../ortak/parcalar.js";
import { programAraci } from "../cekirdek/ozet.js";
import { yerelTumAjanlar } from "../ortak/yanit.js";
import { etkinEkran } from "../ortak/proje.js";
import { renk } from "../ortak/tema.js";
import { terminalAcik, terminaleGit } from "./gorevler.js";

// Alttaki ajan bloğunun gösterdiği ajan: başlık ve düğme de onu kullanır.
const gosterilen = () => focused()?.agent ?? null;

export default class GorevBaslik {
  init(cx) {
    if (checking()) return;
    // Odak değişimi başlığa yansısın.
    cx.timer.every(500, (cx) => {
      if (window()?.visible !== true || etkinEkran() !== "gorevler" || !terminalAcik()) return;
      const terminal = gosterilen();
      if (terminal === this.terminal) return;
      this.terminal = terminal;
      cx.notify();
    });
  }

  render() {
    const t = renk();
    const terminal = gosterilen();
    const ajan = yerelTumAjanlar().find((a) => a.address === terminal);
    return h_flex().size_full().items_center().gap(12).px(16).text_size(13).line_height("20px")
      .border_b_1().border_color(t.border).bg(t.zemin).text_color(t.foreground)
      .when(Boolean(ajan), (el) => el
        .child(aracKaresi(programAraci(ajan.program)))
        .child(div().min_w_0().truncate().font_medium().child(ajanAdi(ajan)))
        .child(durumNoktasi(ajan.status, { yazili: true })))
      .child(div().flex_1())
      // Bölmesiz alt ajanda tam ekran, onu başlatan terminaldir.
      .when(Boolean(terminal), (el) => el.child(dugme("gorev-tam-ekran",
        ajan && ajan.ac !== ajan.address ? "Başlatan terminali aç" : "Tam ekran aç",
        () => terminaleGit(ajan ?? { address: terminal, ac: terminal })).h(28).text_size(13)));
  }
}
