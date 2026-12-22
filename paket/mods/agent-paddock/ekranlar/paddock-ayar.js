// Paddock ayarları: solda sekmeler, sağda gövde. Her değişiklik anında kaydedilir.
import { m } from "../cekirdek/dil.js";
import { div } from "gpui-kit";
import { v_flex, h_flex, Button } from "gpui-base";
import { checking, closeOverlay } from "herdr";
import { baslik, camPencere, dugme, camSatir, kose } from "../ortak/parcalar.js";
import { renk } from "../ortak/tema.js";
import { BildirimSekmesi, GenelSekme, OfisSekmesi } from "./ayar/basit.js";
import { KullanimSekmesi } from "./ayar/kullanim.js";
import { ProjelerSekmesi } from "./ayar/projeler.js";
import { TemaAyari } from "./tema-ayari.js";

// Yeni modül buraya bir satırla eklenir. gorunum: constructor(cx, props) + ciz(cx).
const SEKMELER = [
  { kimlik: "genel", ad: "Genel", gorunum: GenelSekme },
  { kimlik: "gorunum", ad: "Görünüm", gorunum: TemaAyari },
  { kimlik: "kullanim", ad: "Kullanım", gorunum: KullanimSekmesi },
  { kimlik: "bildirimler", ad: "Bildirimler", gorunum: BildirimSekmesi },
  { kimlik: "ofis", ad: "Ofis", gorunum: OfisSekmesi },
  { kimlik: "projeler", ad: "Projeler", gorunum: ProjelerSekmesi },
];

export default class PaddockAyar {
  constructor(_view, props) {
    this.p = props;
    this.secili = 0;
    this.gorunumler = new Map();
  }

  init(cx) {
    this.odak = SEKMELER.map(() => cx.focus_handle());
    for (const s of SEKMELER) this.gorunumler.set(s.kimlik, new s.gorunum(cx, this.p));
    if (!checking()) cx.timer.after(0, () => this.odak[this.secili].focus());
  }

  sec(i, cx) {
    this.secili = i;
    cx.notify();
  }

  tus(e, cx) {
    const yon = e.key === "down" ? 1 : e.key === "up" ? -1 : 0;
    if (!yon) return;
    cx.stop_propagation();
    this.sec((this.secili + yon + SEKMELER.length) % SEKMELER.length, cx);
    this.odak[this.secili].focus();
  }

  render(cx) {
    const t = renk();
    const sekme = SEKMELER[this.secili];
    return camPencere(v_flex().size_full().gap(12).p(16).bg(t.popover).text_color(t.foreground).text_size(14).line_height("20px")
      .child(baslik(m("Paddock ayarları")))
      .child(h_flex().flex_1().min_h(0).items_start().gap(16)
        .child(v_flex().w(128).flex_none().h_full().gap(4)
          .on_key_down((e, cx) => this.tus(e, cx))
          .children(SEKMELER.map((s, i) => camSatir(Button.new(`ayar-sekme-${s.kimlik}`).track_focus(this.odak[i])
            .accessibility_label(i === this.secili ? m("{ad}, seçili", { ad: m(s.ad) }) : m(s.ad)).selected(i === this.secili)
            .flex().flex_none().items_center().justify_start().w_full().h(32).px(8).rounded(kose("dugme")).cursor_pointer()
            .border_1().border_color("#00000000")
            .when(i === this.secili, (el) => el.bg(t.selected)), i === this.secili)
            .hover((s2) => s2.bg(i === this.secili ? t.selected : t.hover)).focus((s2) => s2.border_color(t.odak))
            .on_click((_e, cx) => this.sec(i, cx))
            .child(m(s.ad)))))
        // Kimlik sekmeye bağlı: her sekme kendi kaydırma yerini tutar.
        .child(v_flex().id(`paddock-ayar-govde-${sekme.kimlik}`).flex_1().min_w_0().h_full().overflow_y_scrollbar().gap(12)
          .child(this.gorunumler.get(sekme.kimlik).ciz(cx))))
      .child(h_flex().flex_none().child(dugme("paddock-ayar-kapat", m("Kapat"), () => closeOverlay(this.p.overlay)))));
  }
}
