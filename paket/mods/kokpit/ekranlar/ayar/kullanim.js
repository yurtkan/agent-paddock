// Kokpit ayarlarının Kullanım sekmesi: canlı önizleme ve gösterge seçenekleri.
import { div } from "gpui-kit";
import { v_flex, h_flex, Button, Input, InputState } from "gpui-base";
import { esikDegistir, KULLANIM_VARSAYILAN } from "../../cekirdek/kullanim-ayar.js";
import { ARACLAR } from "../../cekirdek/ozet.js";
import { renkGecerli } from "../../cekirdek/temalar.js";
import { kullanimAyari, kullanimAyarYaz } from "../../ortak/ayarlar.js";
import { halkaGrubu, kotaNotu, kotaSiniri } from "../../ortak/kota-gorunum.js";
import { aracKaresi, dugme, camAlan, camKart, kose } from "../../ortak/parcalar.js";
import { ARAC_AD, renk } from "../../ortak/tema.js";
import { secim } from "./basit.js";

const HAZIR = [["#eec27a", "Sarı"], ["#ff8f7d", "Mercan"], ["#8fdccb", "Nane"], ["#7db4ef", "Mavi"], ["#d3b6ee", "Lila"]];
const RENKLER = [["normal", "Normal"], ["dikkat", "Dikkat"], ["kritik", "Kritik"]];
const ANAHTARLAR = [["hizUyarisi", "Hız uyarısı"], ["gecenCizgi", "Geçen süre çizgisi"], ["tahmin", "Haftalık tahmin"],
  ["yenilenme", "Yenilenme zamanı"]];

export class KullanimSekmesi {
  constructor(_cx) {
    this.kodlar = {};
    this.hata = null;
    const { renkler } = kullanimAyari();
    for (const [alan] of RENKLER) {
      const kod = InputState.new({ placeholder: "#rrggbb" });
      kod.set_value(renkler[alan] ?? "");
      // Geçerli kod yazılır yazılmaz kaydedilir.
      kod.on("change", (_e, cx) => {
        const deger = kod.value().trim();
        if (!renkGecerli(deger)) return;
        this.hata = null;
        this.renkYaz(alan, deger);
        cx.notify();
      });
      kod.on("submit", (_e, cx) => {
        if (renkGecerli(kod.value().trim())) return;
        this.hata = "Renk kodu # ile başlayan 6 haneli olmalı. Örnek: #8fdccb";
        cx.notify();
      });
      this.kodlar[alan] = kod;
    }
  }

  renkYaz(alan, deger) {
    kullanimAyarYaz({ renkler: { ...kullanimAyari().renkler, [alan]: deger } });
  }

  renkSec(alan, deger, cx) {
    this.hata = null;
    this.renkYaz(alan, deger);
    this.kodlar[alan].set_value(deger ?? "");
    cx.notify();
  }

  varsayilanRenkler(cx) {
    this.hata = null;
    kullanimAyarYaz({ renkler: { ...KULLANIM_VARSAYILAN.renkler } });
    for (const [alan] of RENKLER) this.kodlar[alan].set_value(KULLANIM_VARSAYILAN.renkler[alan] ?? "");
    cx.notify();
  }

  // Üç örnek pencere: her seviyeden biri, yenilenmeye az kaldığı için hız uyarısı karışmaz.
  onizleme(ayar) {
    const t = renk();
    const simdi = Date.now();
    const ornekler = [["claude", 40], ["codex", ayar.dikkat + 2], ["agy", Math.min(100, ayar.kritik + 2)]];
    const kutu = camKart(v_flex().flex_none().gap(4).p(12).rounded(kose("alan")).bg(t.sayfa).border_1().border_color(t.border))
      .child(kotaNotu("Önizleme"));
    const pencere = (yuzde) => ({ id: "5saat", yuzde, pencereDk: 300, yenilenme: simdi + 10 * 60_000 });
    if (ayar.bicim === "halka") {
      return kutu.child(halkaGrubu(ornekler.map(([arac, yuzde]) => ({ pencere: pencere(yuzde), arac, ad: ARAC_AD[arac] })),
        simdi, simdi, true, ayar));
    }
    return kutu.children(ornekler.map(([arac, yuzde]) => h_flex().items_start().gap(8)
      .child(div().h(24).flex().items_center().child(aracKaresi(arac)))
      .child(kotaSiniri(pencere(yuzde), simdi, simdi, true, arac, ayar).flex_1().min_w_0())));
  }

  secenekDugmesi(id, etiket, secili, tikla) {
    const t = renk();
    return Button.new(id).accessibility_label(secili ? `${etiket}, seçili` : etiket).tooltip(etiket)
      .flex().flex_none().items_center().justify_center().size(28).rounded(14).cursor_pointer()
      .border_1().border_color(secili ? t.foreground : "#00000000")
      .hover((s) => s.bg(t.hover)).focus((s) => s.border_color(t.odak))
      .on_click((_e, cx) => tikla(cx));
  }

  renkSatiri(alan, ad, ayar) {
    const t = renk();
    const secili = ayar.renkler[alan];
    const hazir = alan === "normal" ? [[null, "Temanın rengi"], ...HAZIR] : HAZIR;
    return h_flex().flex_none().gap(4).items_center().flex_wrap()
      .child(div().w(56).flex_none().text_size(13).child(ad))
      .children(hazir.map(([kod, adi], i) => this.secenekDugmesi(`kullanim-renk-${alan}-${i}`, `${ad}: ${adi}`,
        secili === kod, (cx) => this.renkSec(alan, kod, cx))
        .child(div().size(18).rounded(9).bg(kod ?? t.accent))))
      .child(camAlan(h_flex().w(104).h(32).px(8).items_center().rounded(kose("alan")).border_1().border_color(t.border).bg(t.sayfa))
        .child(Input.new(this.kodlar[alan]).w_full()));
  }

  esikSatiri(alan, ad, ayar) {
    const degistir = (yon) => (cx) => {
      kullanimAyarYaz(esikDegistir(kullanimAyari(), alan, yon));
      cx.notify();
    };
    return h_flex().flex_none().gap(8).items_center()
      .child(div().w(120).flex_none().text_size(13).child(ad))
      .child(dugme(`kullanim-${alan}-azalt`, "−", degistir(-1)).accessibility_label(`${ad} azalt`))
      .child(div().w(48).text_center().font_semibold().child(`%${ayar[alan]}`))
      .child(dugme(`kullanim-${alan}-artir`, "+", degistir(1)).accessibility_label(`${ad} artır`));
  }

  ciz(_cx) {
    const t = renk();
    const ayar = kullanimAyari();
    const sec = (alan, ad, secenekler) => secim(`kullanim-${alan}`, ad, secenekler, ayar[alan],
      (deger) => kullanimAyarYaz({ [alan]: deger }));
    const etiket = (metin) => div().flex_none().text_size(13).text_color(t.muted).child(metin);
    return v_flex().flex_none().gap(12)
      .child(this.onizleme(ayar))
      .child(sec("goster", "Gösterilen", [["kullanilan", "Kullanılan"], ["kalan", "Kalan"]]))
      .child(sec("bicim", "Biçim", [["cubuk", "Çubuk"], ["halka", "Halka"], ["sayi", "Sayı"]]))
      .child(sec("renklendirme", "Renklendirme", [["durum", "Duruma göre"], ["arac", "Araca göre"], ["tek", "Tek renk"]]))
      .child(etiket(ayar.renklendirme === "tek" ? "Dolgu her seviyede Normal rengindedir."
        : ayar.renklendirme === "arac" ? "Dolgu araç rengindedir; dikkat ve kritikte uyarı rengine geçer."
        : "Dolgu seviyenin rengini alır."))
      .child(etiket("Renkler"))
      .children(RENKLER.map(([alan, ad]) => this.renkSatiri(alan, ad, ayar)))
      .when(Boolean(this.hata), (el) => el.child(div().flex_none().text_size(13).text_color(t.blocked).child(this.hata)))
      .child(h_flex().flex_none().child(dugme("kullanim-renk-varsayilan", "Varsayılana dön", (cx) => this.varsayilanRenkler(cx))))
      .child(etiket("Eşikler (kullanılan yüzde)"))
      .child(this.esikSatiri("dikkat", "Dikkat eşiği", ayar))
      .child(this.esikSatiri("kritik", "Kritik eşiği", ayar))
      .children(ANAHTARLAR.map(([alan, ad]) => secim(`kullanim-${alan}`, ad, [["acik", "Açık"], ["kapali", "Kapalı"]],
        ayar[alan] ? "acik" : "kapali", (deger) => kullanimAyarYaz({ [alan]: deger === "acik" }))))
      .child(etiket("Gösterilen araçlar"))
      .child(h_flex().flex_none().gap(8).flex_wrap().children(ARACLAR.map((arac) => {
        const acik = ayar.araclar.includes(arac);
        return dugme(`kullanim-arac-${arac}`, `${acik ? "✓ " : ""}${ARAC_AD[arac]}`, (cx) => {
          const onceki = kullanimAyari().araclar;
          kullanimAyarYaz({ araclar: acik ? onceki.filter((a) => a !== arac) : [...onceki, arac] });
          cx.notify();
        }).accessibility_label(`${ARAC_AD[arac]}, ${acik ? "gösteriliyor" : "gizli"}`);
      })));
  }
}
