// "+" ve "Ajan başlat" menüsü (openOverlay popup). Yerleşik "new-menu" yalnızca etkin
// space'te açtığı için bizim. Seçim yapılmadan hiçbir şey açılmaz.
import { m } from "../cekirdek/dil.js";
import { div, svg, image } from "gpui-kit";
import { v_flex, Button } from "gpui-base";
import { knownAgents, spaces, run, props, closeOverlay, checking } from "herdr";
import { ajanArgv } from "../cekirdek/ayarlar.js";
import { programAraci } from "../cekirdek/ozet.js";
import { ayarDosyasi, ayarOku, onayGerekli, talimatOnayla } from "../ortak/ayarlar.js";
import { renk } from "../ortak/tema.js";
import { ikon, dugme, talimatKutusu, camSatir, camPencere, kose } from "../ortak/parcalar.js";
import { seciliProje, projeAdi, projeMenuAc } from "../ortak/proje.js";

// Seçili proje; "Tüm projeler"de etkin space. null: açılacak yer yok.
function hedef() {
  const yerel = spaces().filter((s) => !s.machine);
  const secili = seciliProje();
  if (secili) {
    const uyan = yerel.filter((s) => secili.spaceler.includes(s.id));
    return { ad: secili.ad, yol: secili.yol, space: (uyan.find((s) => s.active) ?? uyan[0])?.id };
  }
  const etkin = yerel.find((s) => s.active);
  return etkin ? { ad: etkin.folder ? projeAdi(etkin.folder) : etkin.name, yol: etkin.folder, space: etkin.id } : null;
}

export default class BaslatMenu {
  init(cx) {
    this.ajanlar = null;
    // Tutamaçlar render içinde üretilemez.
    this.odak = new Map([["terminal", cx.focus_handle()]]);
    if (checking()) return;
    cx.spawn(async (cx) => {
      try {
        const ajanlar = (await knownAgents()).filter((a) => a.installed);
        for (const a of ajanlar) this.odak.set(a.key, cx.focus_handle());
        this.ajanlar = ajanlar;
      } catch {
        this.hata = true;
      }
      cx.notify();
    });
    cx.spawn(async (cx) => {
      await cx.sleep(0);
      this.odak.get("terminal")?.focus();
    });
  }

  baslat(cx, ajan) {
    const h = hedef();
    if (!h || this.mesgul) return;
    this.onay = null;
    this.mesgul = true;
    this.baslatmaHatasi = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        let ek = {};
        if (ajan) {
          const { ayarlar } = h.yol ? await ayarOku(h.yol) : { ayarlar: {} };
          if (onayGerekli(h.yol, ayarlar.talimat)) {
            this.onay = { yol: h.yol, ajan, talimat: ayarlar.talimat };
            return;
          }
          const arac = programAraci(ajan) ?? programAraci({ key: ajan.run?.[0] });
          const secim = [ayarlar.yazan, ayarlar.denetleyen].find((a) => a?.arac === arac && arac);
          ek = { argv: secim ? ajanArgv(ajan.run, arac, secim.model) : ajan.run };
          if (ayarlar.talimat) ek.task = ayarlar.talimat;
        }
        if (h.yol !== hedef()?.yol || h.space !== hedef()?.space) throw new Error(m("Proje seçimi değişti. Yeniden dene."));
        if (h.space) run("tab.new", { space: h.space, ...ek });
        else run("space.new", { folder: h.yol, machine: "", ...ek });
        closeOverlay(props().overlay);
      } catch (e) {
        this.baslatmaHatasi = String(e?.message ?? e);
      } finally {
        this.mesgul = false;
        cx.notify();
      }
    });
  }

  tus(e, cx) {
    if (e.key !== "up" && e.key !== "down") return;
    const sira = [...this.odak.values()];
    const i = sira.findIndex((h) => h.is_focused());
    cx.stop_propagation();
    sira[(i + (e.key === "down" ? 1 : sira.length - 1)) % sira.length]?.focus();
  }

  satir(anahtar, simge, ad, ajan) {
    const t = renk();
    return camSatir(Button.new(`baslat-${anahtar}`).track_focus(this.odak.get(anahtar))
      .flex().flex_none().items_center().justify_start().gap(12).h(32).px(12).rounded(kose("dugme")).cursor_pointer()
      .border_1().border_color("#00000000").text_color(t.foreground)
      .hover((s) => s.bg(t.selected)).focus((s) => s.border_color(t.odak))
      .on_click((_e, cx) => this.baslat(cx, ajan))
      .child(simge)
      .child(div().flex_1().truncate().child(ad)));
  }

  render() {
    const t = renk();
    const h = hedef();
    const govde = camPencere(v_flex().id("baslat-menu").size_full().p(8).gap(4).bg(t.popover).text_size(14)
      .on_key_down((e, cx) => this.tus(e, cx)));
    const not = (metin) => div().px(12).py(4).text_size(13).text_color(t.muted).child(metin);
    if (!h) return govde
      .child(not(m("Açılacak proje yok. Önce bir proje seç.")))
      .child(dugme("baslat-sec", m("Proje seç"), () => {
        closeOverlay(props().overlay);
        projeMenuAc();
      }, { birincil: true }));
    if (this.onay) return govde.child(talimatKutusu(this.onay.talimat, ayarDosyasi(this.onay.yol), (cx) => {
      const { yol, talimat, ajan } = this.onay;
      if (yol !== hedef()?.yol) {
        this.onay = null;
        this.baslatmaHatasi = m("Proje seçimi değişti. Yeniden dene.");
        return cx.notify();
      }
      talimatOnayla(yol, talimat);
      this.baslat(cx, ajan);
    }, (cx) => { this.onay = null; cx.notify(); }));
    return govde
      .when(Boolean(this.baslatmaHatasi), (el) => el.child(div().text_color(t.blocked).child(this.baslatmaHatasi)))
      .child(div().px(12).py(4).truncate().text_size(13).text_color(t.muted).child(m("Proje: {ad}", { ad: h.ad })))
      .child(v_flex().id("baslat-liste").flex_1().min_h(0).overflow_y_scrollbar()
        .child(this.satir("terminal", ikon("term", 14).text_color(t.foreground), "Terminal"))
        .children((this.ajanlar ?? []).map((a) => this.satir(a.key,
          a.tint ? svg(a.icon).size(14).flex_none().text_color(t.foreground) : image(a.icon).w(14).h(14).flex_none(), a.name, a)))
        .when(this.hata, (el) => el.child(not(m("Ajanlar denetlenemedi. Menüyü yeniden aç."))))
        .when(!this.hata && !this.ajanlar, (el) => el.child(not(m("Kurulu ajanlar denetleniyor…"))))
        .when(this.ajanlar?.length === 0, (el) => el.child(not(m("Kurulu ajan bulunamadı.")))));
  }
}
