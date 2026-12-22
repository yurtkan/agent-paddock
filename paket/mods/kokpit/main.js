// Tek mod, çok parça: düzen her bloğa props.parca verir. Modlar birbirinden kod
// alamadığı için bütün ekranlar bu klasörde yaşar.
import { View, div } from "gpui-kit";
import { props, nextCommand, checking, setShared } from "herdr";
import { dilAyarla, m } from "./cekirdek/dil.js";
import { kokpitAyar } from "./ortak/ayarlar.js";
import Menu from "./ekranlar/menu.js";
import Ust from "./ekranlar/ust.js";
import Sekmeler from "./ekranlar/sekmeler.js";
import ProjeMenu from "./ekranlar/proje-menu.js";
import YeniProje from "./ekranlar/yeni-proje.js";
import TerminalBos from "./ekranlar/terminal-bos.js";
import Onay from "./ekranlar/onay.js";
import Bolme from "./ekranlar/bolme.js";
import BaslatMenu from "./ekranlar/baslat-menu.js";
import Genel from "./ekranlar/genel.js";
import Gorevler from "./ekranlar/gorevler.js";
import Yan from "./ekranlar/yan.js";
import Kullanim from "./ekranlar/kullanim.js";
import Ofis from "./ekranlar/ofis.js";
import Ara from "./ekranlar/ara.js";
import Ayarlar from "./ekranlar/ayarlar.js";
import Bildirim from "./ekranlar/bildirim.js";
import GorevBaslik, { GorevBos } from "./ekranlar/gorev-baslik.js";
import TemaMenu from "./ekranlar/tema-menu.js";
import KokpitAyar from "./ekranlar/kokpit-ayar.js";
import MakineMenu from "./ekranlar/makine-menu.js";

// Her çizim ve komuttan önce: dil ayarı değişmiş olabilir.
const dilUygula = () => dilAyarla(kokpitAyar().dil);

// Düzende boşluk tutan blok.
class Bosluk { render() { return div(); } }

const PARCALAR = {
  menu: Menu, ust: Ust, sekmeler: Sekmeler, "proje-menu": ProjeMenu, "yeni-proje": YeniProje,
  "terminal-bos": TerminalBos, onay: Onay, bolme: Bolme, "baslat-menu": BaslatMenu,
  genel: Genel, gorevler: Gorevler, yan: Yan, kullanim: Kullanim, ofis: Ofis, ara: Ara, ayarlar: Ayarlar, bildirim: Bildirim, "gorev-baslik": GorevBaslik, bosluk: Bosluk,
  "gorev-bos": GorevBos, "tema-menu": TemaMenu, "kokpit-ayar": KokpitAyar, "makine-menu": MakineMenu,
};

export default class Kokpit extends View {
  init(_props, cx) {
    dilUygula();
    const p = props() ?? {};
    // "Açılışta: Genel bakış": "ust" son ekranı geri yüklemeden önce, oturumda bir kez.
    if (p.parca === "ust" && !checking() && !sessionStorage.getItem("kokpit.acildi")) {
      sessionStorage.setItem("kokpit.acildi", "1");
      if (kokpitAyar().acilis === "genel") setShared("kokpit.ekran", "genel");
    }
    const Parca = PARCALAR[p.parca ?? "genel"];
    this.parca = Parca ? new Parca(this, p) : null;
    this.parca?.init?.(cx);
    if ((this.parca?.odaklan || this.parca?.komut) && !checking()) cx.spawn(async (cx) => {
      for (;;) {
        const komut = await nextCommand();
        dilUygula();
        if (komut === "focus") this.parca.odaklan?.();
        else this.parca.komut?.(komut);
        cx.notify();
      }
    });
  }
  render(cx) {
    dilUygula();
    return this.parca ? this.parca.render(cx) : div().child(m("Bilinmeyen parça"));
  }
  async close(cx) { await this.parca?.close?.(cx); }
}
