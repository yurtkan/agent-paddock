import { div } from "gpui-kit";
import { v_flex, h_flex, Input, InputState, Textarea, TextareaState } from "gpui-base";
import { checking, closeOverlay } from "herdr";
import { ARACLAR, VARSAYILAN, ayarlariDogrula } from "../cekirdek/ayarlar.js";
import { ayarOku, ayarYaz } from "../ortak/ayarlar.js";
import { baslik, dugme, iskelet, mesaj, camAlan, camPencere } from "../ortak/parcalar.js";
import { projeAdi } from "../ortak/proje.js";
import { ARAC_AD, renk } from "../ortak/tema.js";

export default class Ayarlar {
  constructor(_view, props) { this.p = props; }

  init(cx) {
    this.talimat = TextareaState.new({ placeholder: "Ajanlara ek talimat", rows: 4 });
    this.roller = ["yazan", "denetleyen"].map((rol) => ({
      rol, arac: null, model: InputState.new({ placeholder: "Varsayılan model" }),
    }));
    if (checking()) return;
    cx.spawn(async (cx) => {
      try {
        this.kayit = await ayarOku(this.p.yol);
        this.talimat.set_value(this.kayit.ayarlar.talimat ?? "");
        for (const r of this.roller) {
          const secim = this.kayit.ayarlar[r.rol];
          r.arac = secim?.arac ?? null;
          r.model.set_value(secim?.model === VARSAYILAN ? "" : secim?.model ?? "");
        }
      } catch (e) {
        this.hata = e.message;
      }
      cx.notify();
    });
  }

  async kaydet(cx) {
    if (this.mesgul) return;
    this.mesgul = true;
    this.hata = null;
    cx.notify();
    try {
      const veri = { talimat: this.talimat.value() };
      for (const { rol, arac, model } of this.roller) {
        if (arac) veri[rol] = { arac, model: model.value().trim() || VARSAYILAN };
      }
      await ayarYaz(this.p.yol, ayarlariDogrula(veri), this.kayit.metin);
      closeOverlay(this.p.overlay);
    } catch (e) {
      this.hata = e.message;
    } finally {
      this.mesgul = false;
      cx.notify();
    }
  }

  render() {
    const t = renk();
    const alan = (girdi) => camAlan(div().px(8).py(4).rounded(4).border_1().border_color(t.border)).child(girdi.w_full());
    return camPencere(v_flex().size_full().gap(12).p(16).bg(t.popover).text_color(t.foreground))
      .child(baslik(`${projeAdi(this.p.yol)} · Ayarlar`))
      .child(v_flex().id("ayarlar-govde").flex_1().min_h(0).overflow_y_scrollbar().gap(12)
        .when(!this.kayit && !this.hata, (el) => el.child(iskelet()))
        .when(Boolean(this.kayit), (el) => el.children(this.roller.map((r) => v_flex().gap(4)
          .child(div().child(r.rol === "yazan" ? "Varsayılan yazan" : "Varsayılan denetleyen"))
          .child(h_flex().gap(4).flex_wrap().children([null, ...ARACLAR].map((arac) =>
            dugme(`ayar-${r.rol}-${arac}`, ARAC_AD[arac] ?? "Otomatik", (cx) => {
              r.arac = arac;
              r.model.set_value("");
              cx.notify();
            }, { birincil: r.arac === arac }))))
          .when(Boolean(r.arac), (el) => el.child(alan(Input.new(r.model))))))
          .child(div().child("Ajanlara ek talimat"))
          .child(alan(Textarea.new(this.talimat).h(88))))
        .when(Boolean(this.hata), (el) => el.child(mesaj("Proje ayarları", this.hata, { hata: true }))))
      .child(h_flex().gap(8)
        .child(dugme("ayar-kaydet", "Kaydet", (cx) => cx.spawn((cx) => this.kaydet(cx)),
          { birincil: true, kapali: !this.kayit || this.mesgul }))
        .child(dugme("ayar-kapat", "Kapat", () => closeOverlay(this.p.overlay))));
  }
}
