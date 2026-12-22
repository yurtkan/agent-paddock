// Tema ayarlarının başlıksız gövdesi: tema penceresi ve Paddock ayarlarının Görünüm sekmesi kullanır.
import { m } from "../cekirdek/dil.js";
import { createHash } from "crypto";
import * as fs from "fs/promises";
import { div } from "gpui-kit";
import { v_flex, h_flex, Button, Input, InputState, Slider, SliderState, SliderTrack, SliderIndicator, SliderThumb } from "gpui-base";
import { appHome, checking, pickFiles, run, setShared, shared, theme } from "herdr";
import { arkaUyarisi, gorselUzantisi, renkGecerli, SAYDAMLIK_EN_COK, temaEzilmis, TEMALAR, VARSAYILAN_SECIM, VURGULAR, ZEMINLER } from "../cekirdek/temalar.js";
import { anahtar, camAlan, camSatir, dugme, hap, kose } from "../ortak/parcalar.js";
import { temaSec, temaSecimi, TEMA_HATA } from "../ortak/proje.js";
import { renk, TEMA_GORSEL_HATA, TEMA_ONIZLEME } from "../ortak/tema.js";

const ADIM = 5;

export class TemaAyari {
  constructor(cx) {
    this.kod = InputState.new({ placeholder: "#rrggbb" });
    this.odak = TEMALAR.map(() => cx.focus_handle());
    this.camOdak = cx.focus_handle();
    this.kaydiriciOdak = cx.focus_handle();
    this.kaydirici = SliderState.new({ min: 0, max: SAYDAMLIK_EN_COK, step: 1, value: temaSecimi().saydamlik });
    // Sürüklerken yalnız önizlenir; dosyaya bırakınca yazılır.
    this.kaydirici.on("change", (deger, cx) => {
      this.surukleme = Math.round(deger);
      setShared(TEMA_ONIZLEME, this.surukleme);
      cx.notify();
    });
    this.kaydirici.on("release", (deger, cx) => this.sec({ saydamlik: Math.round(deger) }, cx));
    this.arkaOdak = cx.focus_handle();
    this.arkaKaydirici = SliderState.new({ min: 0, max: 100, step: 1, value: temaSecimi().arkaSaydamlik });
    // Pencere saydamlığı ancak düzen yazılınca görünür: sürüklerken yalnız yüzde değişir.
    this.arkaKaydirici.on("change", (deger, cx) => {
      this.arkaSurukleme = Math.round(deger);
      cx.notify();
    });
    this.arkaKaydirici.on("release", (deger, cx) => this.sec({ arkaSaydamlik: Math.round(deger) }, cx));
    this.kod.set_value(temaSecimi().vurgu ?? "");
    this.kod.on("submit", (_e, cx) => this.koduUygula(cx));
    if (checking()) return;
    // Yarım kalmış bir sürükleme önizlemesi kalmasın.
    setShared(TEMA_ONIZLEME, null);
    // Renk ve hata düzen yazıldıktan sonra değişir; pencere güncel kalsın.
    cx.timer.every(500, (cx) => cx.notify());
  }

  /** Klavyeyi seçili temaya verir. */
  odaklan() { this.odak[TEMALAR.findIndex((t) => t.id === temaSecimi().tema)].focus(); }

  sec(degisiklik, cx) {
    temaSec(degisiklik);
    this.surukleme = null;
    this.arkaSurukleme = null;
    setShared(TEMA_ONIZLEME, null);
    if ("zemin" in degisiklik) {
      setShared(TEMA_GORSEL_HATA, null);
      this.gorselHatasi = null;
    }
    this.hata = null;
    if ("vurgu" in degisiklik) this.kod.set_value(degisiklik.vurgu ?? "");
    cx.notify();
  }

  koduUygula(cx) {
    const vurgu = this.kod.value().trim();
    if (renkGecerli(vurgu)) return this.sec({ vurgu }, cx);
    this.hata = m("Renk kodu # ile başlayan 6 haneli olmalı. Örnek: #8fdccb");
    cx.notify();
  }

  temaSatiri(tema, i, secim) {
    const t = renk();
    const secili = tema.id === secim.tema;
    return camSatir(Button.new(`tema-${tema.id}`).track_focus(this.odak[i])
      .accessibility_label(secili ? m("{ad}, seçili", { ad: m(tema.ad) }) : m(tema.ad))
      .flex().flex_none().items_center().gap(12).h(36).px(8).rounded(kose("satir")).cursor_pointer()
      .border_1().border_color("#00000000")
      .when(secili, (el) => el.bg(t.selected))
      .hover((s) => s.bg(secili ? t.selected : t.hover)).focus((s) => s.border_color(t.odak))
      .on_click((_e, cx) => this.sec({ tema: tema.id }, cx))
      .child(h_flex().flex_none().gap(4).p(4).rounded(4).bg(tema.sayfa).border_1().border_color(t.border)
        .children([tema.secili, tema.yazi, tema.vurgu].map((c) => div().size(12).rounded(2).bg(c))))
      .child(div().flex_1().child(m(tema.ad)))
      .when(secili, (el) => el.child(div().text_color(t.accent).child("✓"))), secili);
  }

  nokta(vurgu, ad, renkKodu, secim) {
    const t = renk();
    const secili = secim.vurgu === vurgu;
    return Button.new(`vurgu-${ad}`).accessibility_label(secili ? m("{ad}, seçili", { ad }) : ad).tooltip(ad)
      .flex().flex_none().items_center().justify_center().size(28).rounded(hap(28, 14)).cursor_pointer()
      .border_1().border_color(secili ? t.foreground : "#00000000")
      .hover((s) => s.bg(t.hover)).focus((s) => s.border_color(t.odak))
      .on_click((_e, cx) => this.sec({ vurgu }, cx))
      .child(div().size(18).rounded(hap(18, 9)).bg(renkKodu));
  }

  // Ok tuşları ±5, Home/End uçlar.
  kaydiriciTusu(e, cx, alan, enCok) {
    const deger = temaSecimi()[alan];
    const yeni = e.key === "left" || e.key === "down" ? deger - ADIM
      : e.key === "right" || e.key === "up" ? deger + ADIM
        : e.key === "home" ? 0 : e.key === "end" ? enCok : null;
    if (yeni === null) return;
    cx.stop_propagation();
    this.sec({ [alan]: Math.min(enCok, Math.max(0, yeni)) }, cx);
  }

  kaydiriciSatiri({ kimlik, ad, alan, durum, odak, enCok, surukleme, acik }) {
    const t = renk();
    const secili = temaSecimi()[alan];
    const deger = surukleme ?? secili;
    // Seçim başka pencereden değişmiş olabilir.
    if (surukleme == null && durum.value() !== secili) durum.set_value(secili);
    const kaydirici = acik
      ? Slider.new(durum).w_full().child(SliderTrack.new(durum).flex().items_center().h(24).w_full().cursor_pointer()
        .child(SliderIndicator.new(durum).relative().w_full().h(4).rounded(2).bg(t.track)
          .range_style((dolgu) => dolgu.rounded(2).bg(t.birincil))
          .child(SliderThumb.new(durum).size(16).rounded(hap(16, 8)).bg(t.foreground).ml(-8).top(-6))))
      : h_flex().items_center().h(24).w_full().child(div().relative().w_full().h(4).rounded(2).bg(t.track));
    return h_flex().flex_none().items_center().gap(12).when(!acik, (el) => el.opacity(0.45))
      .child(div().flex_none().child(ad))
      .child(h_flex().id(kimlik).track_focus(odak).flex_1().min_w_0().px(8).rounded(kose("cip"))
        .border_1().border_color("#00000000").focus((s) => s.border_color(t.odak))
        .accessibility_label(m(acik ? "{ad} %{n}" : "{ad} %{n}, kapalı", { ad, n: deger }))
        .when(acik, (el) => el.on_key_down((e, cx) => this.kaydiriciTusu(e, cx, alan, enCok)))
        .child(kaydirici))
      .child(div().flex_none().w(36).text_right().text_color(t.muted).child(m("%{n}", { n: deger })));
  }

  camSatirlari(secim) {
    const t = renk();
    const acik = secim.cam;
    const anahtari = Button.new("tema-cam").track_focus(this.camOdak).accessibility_label(m(acik ? "Cam efekti, açık" : "Cam efekti, kapalı"))
      .flex().flex_none().items_center().when(acik, (el) => el.justify_end()).w(40).h(24).p(2).rounded(hap(24, 12)).cursor_pointer()
      .border_1().border_color(acik ? "#00000000" : t.muted).bg(acik ? t.birincil : t.surface)
      .focus((s) => s.border_color(t.foreground))
      .on_click((_e, cx) => this.sec({ cam: !acik }, cx))
      .child(div().size(18).rounded(hap(18, 9)).bg(acik ? t.birincilYazi : t.muted));
    return [
      h_flex().flex_none().pt(8).items_center().justify_between().gap(12)
        .child(div().child(m("Cam efekti"))).child(anahtari),
      this.kaydiriciSatiri({ kimlik: "tema-saydamlik", ad: m("Saydamlık"), alan: "saydamlik", durum: this.kaydirici,
        odak: this.kaydiriciOdak, enCok: SAYDAMLIK_EN_COK, surukleme: this.surukleme, acik }),
    ];
  }

  // Seçilen dosya uygulama klasörüne içeriğinin özetiyle kopyalanır; öncekiler silinmez.
  gorselSec(cx) {
    // Dosya penceresi açılır pencereyi kapatsa da kopya tamamlanır.
    cx.spawn(async (cx) => {
      try {
        const [kaynak] = await pickFiles({ prompt: m("Görseli seç") }) ?? [];
        if (!kaynak) return;
        const uzanti = gorselUzantisi(kaynak);
        if (!uzanti) throw new Error(m("PNG, JPEG ya da WebP dosyası seç."));
        const veri = await fs.readFile(kaynak);
        const yol = `backgrounds/agent-paddock-${createHash("sha256").update(veri).digest("hex").slice(0, 16)}.${uzanti}`;
        await fs.mkdir(`${appHome()}/backgrounds`, { recursive: true });
        await fs.writeFile(`${appHome()}/${yol}`, veri);
        this.sec({ zemin: "gorsel", gorsel: yol }, cx);
      } catch (e) {
        this.gorselHatasi = m("Görsel alınamadı. {hata}", { hata: e?.message ?? e });
      }
      cx.notify();
    }, { owner: null });
  }

  // Zemine özel denetimler: Masaüstü'nde pencere saydamlığı, Görsel'de dosya seçimi, ardından uyarı.
  zeminSatirlari(secim) {
    const t = renk();
    const not = (metin, c = t.muted) => div().flex_none().text_size(13).text_color(c).child(metin);
    const satirlar = [];
    if (secim.zemin === "cam") {
      satirlar.push(this.kaydiriciSatiri({ kimlik: "tema-arka", ad: m("Arka plan saydamlığı"), alan: "arkaSaydamlik",
        durum: this.arkaKaydirici, odak: this.arkaOdak, enCok: 100, surukleme: this.arkaSurukleme, acik: true }));
    }
    if (secim.zemin === "gorsel") {
      satirlar.push(h_flex().flex_none().child(dugme("tema-gorsel", m("Görsel seç"), (cx) => this.gorselSec(cx))));
      if (!secim.gorsel) satirlar.push(not(m("Görsel seçilmedi, Manzara gösteriliyor.")));
    }
    const hata = this.gorselHatasi ?? shared(TEMA_GORSEL_HATA);
    if (hata) satirlar.push(not(hata, t.blocked));
    if (arkaUyarisi(secim)) satirlar.push(not(m("Açık renkli arka planda menü yazıları zor okunabilir."), t.blocked));
    return satirlar;
  }

  sifirlaDugmesi() {
    return h_flex().flex_none().child(dugme("tema-varsayilan", m("Varsayılana dön"), (cx) => this.sec(VARSAYILAN_SECIM, cx)));
  }

  /** sifirla: m("Varsayılana dön") gövdenin sonunda mı (tema penceresi onu kendisi alta sabitler). */
  ciz(_cx, { sifirla = true } = {}) {
    const t = renk();
    const secim = temaSecimi();
    const etiket = (metin) => div().pt(8).text_size(13).text_color(t.muted).child(metin);
    // Herdr'ın kendi tema seçimi düzenin renklerini ezer.
    const ezilmis = shared("layout") === "agent-paddock" && temaEzilmis(theme(), secim);
    return v_flex().flex_none().gap(8)
      .child(v_flex().flex_none().gap(4).children(TEMALAR.map((x, i) => this.temaSatiri(x, i, secim))))
      .child(etiket(m("Vurgu rengi")))
      .child(h_flex().flex_none().gap(8).flex_wrap()
        .child(this.nokta(null, m("Temanın rengi"), TEMALAR.find((x) => x.id === secim.tema).vurgu, secim))
        .children(VURGULAR.map(([kod, ad]) => this.nokta(kod, m(ad), kod, secim))))
      .child(h_flex().flex_none().gap(8).items_center()
        .child(camAlan(h_flex().flex_1().h(36).px(8).items_center().rounded(kose("alan")).border_1().border_color(t.border).bg(t.sayfa)
          .child(Input.new(this.kod).w_full())))
        .child(dugme("vurgu-uygula", m("Uygula"), (cx) => this.koduUygula(cx))))
      .when(Boolean(this.hata ?? shared(TEMA_HATA)), (el) => el.child(div().text_size(13).text_color(t.blocked)
        .child(this.hata ?? shared(TEMA_HATA))))
      .children(this.camSatirlari(secim))
      .child(etiket(m("Arka plan")))
      .child(anahtar("tema-zemin", ZEMINLER.map(([k, ad]) => [k, m(ad)]), secim.zemin, (zemin, cx) => this.sec({ zemin }, cx)).flex_none())
      .children(this.zeminSatirlari(secim))
      .when(Boolean(ezilmis), (el) => el.child(v_flex().flex_none().gap(8).pt(8)
        .child(div().text_size(13).text_color(t.blocked)
          .child(m("Herdr ayarlarında seçili tema Agent Paddock renklerinin önüne geçiyor.")))
        .child(h_flex().child(dugme("tema-herdr", m("Herdr ayarlarını aç"), () => run("app.settings", { section: "look" }))))))
      .when(sifirla, (el) => el.child(this.sifirlaDugmesi()));
  }
}
