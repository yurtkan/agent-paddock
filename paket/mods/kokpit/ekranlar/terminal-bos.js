// Terminal ekranında gösterilecek terminal yokken: dört hal.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { notify } from "herdr";
import { OLCU } from "../ortak/tema.js";
import { dugme, mesaj, iskelet } from "../ortak/parcalar.js";
import {
  projeler, seciliProje, yerelSpaceler, listeDurumu, projeAc, yeniKimlik, projeMenuAc, yeniProjeAc, ajanMenusuAc,
} from "../ortak/proje.js";

export default class TerminalBos {
  terminalAc(cx, yol) {
    if (this.aciyor) return;
    this.aciyor = true;
    cx.spawn(async (cx) => {
      try {
        await projeAc(cx, yol, yeniKimlik());
      } catch (e) {
        notify({ title: "Terminal açılamadı", body: `${yol}: ${e?.message ?? e} Klasörün durduğunu denetle.`, level: "error" });
      }
      this.aciyor = false;
      cx.notify();
    });
  }

  icerik() {
    const durum = listeDurumu();
    if (durum === "loading") return iskelet();
    if (durum === "unavailable") return mesaj("Açık terminaller okunamadı", "herdr-core'a ulaşılamıyor. Herdr'ı yeniden başlat.", { hata: true });
    const secili = seciliProje();
    // Projenin space'i var ama henüz etkin değil: geçiş sürüyor.
    if (secili?.spaceler.length) return iskelet();
    if (secili) return mesaj("Bu projede açık terminal yok", `${secili.ad} klasöründe bir terminal aç ya da ajan başlat.`, {
      eylem: h_flex().gap(8)
        .child(dugme("bos-terminal", "Terminal aç", (cx) => this.terminalAc(cx, secili.yol), { birincil: true }))
        .child(dugme("bos-ajan", "Ajan başlat", () => ajanMenusuAc())),
    });
    if (yerelSpaceler().length) return mesaj("Uzak terminal gösterilmiyor", "Bu bilgisayardaki bir terminal için yukarıdan sekme seç.");
    const var_ = projeler().length > 0;
    return mesaj("Açık terminal yok", var_ ? "Terminal açmak için bir proje seç." : "Başlamak için bir proje ekle.", {
      eylem: var_
        ? dugme("bos-sec", "Proje seç", () => projeMenuAc(), { birincil: true })
        : dugme("bos-yeni", "Yeni proje ekle", () => yeniProjeAc(), { birincil: true }),
    });
  }

  render() {
    return div().size_full().p(OLCU.bosluk).child(this.icerik());
  }
}
