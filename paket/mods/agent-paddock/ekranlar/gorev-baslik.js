// Bölünmüş görünümde alttaki terminalin başlığı: ad, durum, "Tam ekran aç".
import { m } from "../cekirdek/dil.js";
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { checking, focused, shared, window } from "herdr";
import { ajanAdi, ajanDurumu, aracKaresi, dugme, durumNoktasi } from "../ortak/parcalar.js";
import { programAraci } from "../cekirdek/ozet.js";
import { yerelTumAjanlar } from "../ortak/yanit.js";
import { etkinEkran } from "../ortak/proje.js";
import { renk } from "../ortak/tema.js";
import { BOLUNMUS, terminalAcik, terminaleGit } from "./gorevler.js";

// Alttaki ajan bloğunun gösterdiği ajan: başlık ve düğme de onu kullanır.
// Görevler'in doğruladığı adres; odak arada başka yere gittiyse hiçbiri.
const gosterilen = () => {
  const adres = shared(BOLUNMUS) ?? null;
  const odakta = focused()?.agent ?? null;
  return adres && (!odakta || odakta === adres) ? adres : null;
};

export class GorevBos {
  render() {
    const t = renk();
    return div().size_full().p(16).text_size(13).line_height("20px").text_color(t.muted)
      .child(m("Açık terminal yok. Bir görevi başlatınca burada görünür."));
  }
}

export default class GorevBaslik {
  init(cx) {
    if (checking()) return;
    // Odak değişimi başlığa yansısın.
    cx.timer.every(250, (cx) => {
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
    // Boş durumda başlık çubuğu çizilmez.
    if (!terminal) return div().size_full();
    const ajan = yerelTumAjanlar().find((a) => a.address === terminal);
    return h_flex().size_full().items_center().gap(12).px(16).text_size(14).line_height("20px")
      .border_b_1().border_color(t.border).bg(t.zemin).text_color(t.foreground)
      .when(Boolean(ajan), (el) => el
        .child(aracKaresi(programAraci(ajan.program)))
        .child(div().min_w_0().truncate().font_semibold().child(ajanAdi(ajan)))
        .child(durumNoktasi(ajanDurumu(ajan.address, ajan.status), { yazili: true })))
      .child(div().flex_1())
      // Bölmesiz alt ajanda tam ekran, onu başlatan terminaldir.
      .child(dugme("gorev-tam-ekran",
        ajan && ajan.ac !== ajan.address ? m("Başlatan terminali aç") : m("Tam ekran aç"),
        () => terminaleGit(ajan ?? { address: terminal, ac: terminal })));
  }
}
