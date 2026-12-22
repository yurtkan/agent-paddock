// Ofis: proje başına bir oda, altta denetim masası, karşılama ve mola. Sahne ve karakterler
// scripts/ofis-ciz.mjs'in ürettiği görsellerdir; yer hesabı cekirdek/ofis-plan.js'te.
import { div, image } from "gpui-kit";
import { h_flex, v_flex, Button, InputState, Input, ScrollHandle } from "gpui-base";
import { checking, hc, notify, panes, run, settings, window } from "herdr";
import {
  bosMasa, durumSayilari, EN_AZ_ODA, KAPASITE, konum, masaKonumu, ODA_EN, odaBolgesi, odaX, ofisAjanlari,
  olcek, ORTAK_YER_ARALIGI, SAHNE_BOY, sonOkuyucu, taslakAnahtari, taslakTemizlenir, tasanlar, yerlestir, yuruyusYolu,
} from "../cekirdek/ofis-plan.js";
import { programAraci } from "../cekirdek/ozet.js";
import { PanoErisim } from "../ortak/pano.js";
import {
  ekranaGit, etkinEkran, listeDurumu, projeler, projeSec, seciliProje, yeniProjeAc,
} from "../ortak/proje.js";
import { ajanAdi, aracKaresi, dugme, durumNoktasi, iskelet, mesaj } from "../ortak/parcalar.js";
import { ARAC_AD, DURUM_AD, OLCU, renk } from "../ortak/tema.js";
import { soruYanitla, yerelTumAjanlar } from "../ortak/yanit.js";

const HIZ = 70; // dünya birimi / saniye
const OKUMA_ARALIGI = 2000;
const SATIR_SAYISI = 14;
const PANEL_EN = 344;
const PANEL_BOY = 280; // Dar görünümde sahnenin altındaki panel.
const ARA = 12;
const SAHNE_KENAR = 16;
const UST_BOY = 40; // Sayı çubuğu ve altındaki boşluk.
const YOKLAMA = 250;
const GORUNUM_SAYISI = 3;
const SUZGECLER = [["blocked", "bekliyor"], ["working", "çalışıyor"], ["done", "bitti"], ["idle", "boşta"]];
const BOLGELER = [["denetim", "Denetim odası"], ["karsilama", "Seni bekleyenler"], ["mola", "Mola"]];

const gorsel = (kat, ad, x, y, en, boy) => image(`mods/kokpit/ekranlar/ofis/${kat}/${ad}.png`)
  .absolute().left(x).top(y).w(en).h(boy);
const programAdi = (a) => ARAC_AD[programAraci(a.program)] ?? a.program?.name ?? "Ajan";
const gorunum = (adres) => [...adres].reduce((s, c) => (s * 3 + c.charCodeAt(0)) % 997, 0) % GORUNUM_SAYISI;
const gorunur = () => window()?.visible === true && etkinEkran() === "ofis";

function terminaleGit(ajan) {
  try {
    ekranaGit("terminal");
    // Bölmesiz alt ajan yerine onu başlatan terminal açılır.
    run("agent.focus", { terminal: ajan.ac });
    if (panes().some((p) => p.terminal === ajan.ac)) run("pane.focus", { terminal: ajan.ac });
  } catch (hata) {
    notify({ title: "Terminal açılamadı", body: String(hata?.message ?? hata), level: "error" });
  }
}

export default class Ofis {
  init(cx) {
    this.tutamac = cx.focus_handle();
    this.kaydir = ScrollHandle.new();
    this.secili = null;
    this.suzgec = null;
    this.boyut = { en: 0, boy: 0 };
    this.sahneAlani = { en: 0, boy: 0 };
    this.kat = 2;
    this.yerler = new Map();
    this.konumlar = new Map();
    this.nesil = 0;
    this.imza = "";
    this.sonVeri = null;
    this.model = null; // Son veri güncellemesi; render yalnızca bunu çizer.
    this.modelImzasi = "";
    this.dongu = false;
    this.ekrandaki = null; // { adres, satirlar, hata }
    this.okumaZamani = -Infinity;
    this.oku = sonOkuyucu(async (adres) => {
      try {
        const r = await hc(["read", adres, "--lines", String(SATIR_SAYISI)]);
        return r.code === 0
          ? { adres, satirlar: r.stdout.trimEnd().split(/\r?\n/).slice(-SATIR_SAYISI), hata: null }
          : { adres, satirlar: [], hata: r.stderr.trim() || `hc ${r.code}` };
      } catch (e) {
        return { adres, satirlar: [], hata: String(e?.message ?? e) };
      }
    }, (adres) => gorunur() && this.secili === adres);
    this.mesgul = new Set();
    this.yanitHata = new Map();
    this.taslak = null; // Girişteki metnin sahibi (taslakAnahtari).
    this.yanit = InputState.new({ placeholder: "Başka bir yanıt yaz" });
    this.yanit.on("submit", (_e, cx) => {
      const taslak = this.taslak;
      const metin = this.yanit.value().trim();
      // Enter anındaki veri: soru ya da hedef değiştiyse güncelleme taslağı siler, gönderilmez.
      this.guncelle(cx);
      const kisi = this.seciliKisi();
      if (kisi?.soru && metin && taslak === this.taslak) this.yanitGonder(cx, kisi, metin);
    });
    this.erisim = new PanoErisim(() => {
      const secili = seciliProje();
      if (secili) return [secili.yol];
      return listeDurumu() === "loading" ? null : projeler().map((p) => p.yol);
    }, gorunur);
    this.baslat(cx);
  }

  odaklan() { this.tutamac.focus(); }

  close() { this.erisim.kapat(); }

  // Veri döngüsü yalnızca ekran ve pencere görünürken yaşar; dönüşte render yeniden başlatır.
  baslat(cx) {
    if (this.dongu || checking() || !gorunur()) return;
    this.dongu = true;
    cx.spawn(async (cx) => {
      try {
        // render'dan başlatılmış olabilir: cx.notify render aşamasında yasak.
        await cx.sleep(0);
        while (gorunur()) {
          this.erisim.esitle(cx);
          this.guncelle(cx);
          this.terminalOku(cx);
          await cx.sleep(YOKLAMA);
        }
      } finally {
        this.dongu = false;
        this.erisim.kapat();
        // Yürüyüşler iptal; dönüşte herkes yerinde görünür.
        this.konumlar.clear();
        this.nesil++;
        this.modelImzasi = "";
        this.okumaZamani = -Infinity;
      }
    });
  }

  veriModeli() {
    const durum = listeDurumu();
    if (durum === "loading" || durum === "unavailable") return { durum };
    const secili = seciliProje();
    const liste = (secili ? [secili] : projeler()).map(({ yol, ad, spaceler }) => ({ yol, ad, spaceler }));
    if (!liste.length) return { durum: "bos" };
    // Ekrana dönünce pano yeniden okunurken son görüntü kalsın.
    let veri = this.erisim.oku();
    const secim = liste.map((p) => p.yol).join("\n");
    if (veri.durum !== "yukleniyor") this.sonVeri = { secim, veri };
    else if (this.sonVeri?.secim === secim) veri = this.sonVeri.veri;
    else return { durum: "loading" };
    const adlar = new Map(liste.map((p) => [p.yol, p.ad]));
    const kisiler = ofisAjanlari(yerelTumAjanlar(), veri.gorevler, liste)
      .map((k) => ({ ...k, soru: k.soru && { yol: k.soru.yol, gorev: k.soru.gorev }, gorev: k.gorev && { gorev: k.gorev.gorev }, projeAd: adlar.get(k.yol) }));
    return { durum: "dolu", liste, secim, secili: Boolean(secili), hatalar: veri.hatalar, kisiler };
  }

  // Yürüyüşler burada, veri değişince başlar; render hiçbir şeyi ilerletmez.
  guncelle(cx) {
    const model = this.veriModeli();
    if (model.durum === "dolu") {
      this.yerler = yerlestir(model.kisiler, this.yerler);
      model.yerler = this.yerler;
      if (model.secim !== this.imza) {
        this.imza = model.secim;
        this.nesil++;
        this.konumlar.clear();
      }
      const odalar = model.liste.map((p) => p.yol);
      for (const adres of this.konumlar.keys()) {
        if (!(this.yerler.get(adres)?.yer < KAPASITE)) this.konumlar.delete(adres);
      }
      for (const { ajan } of model.kisiler) {
        const yer = this.yerler.get(ajan.address);
        if (yer.yer < KAPASITE) this.hareket(cx, ajan.address, konum(yer, odalar));
      }
    } else this.konumlar.clear();
    const imza = JSON.stringify({ ...model, yerler: model.yerler && [...model.yerler] });
    if (imza === this.modelImzasi) return;
    this.modelImzasi = imza;
    this.model = model;
    if (model.durum === "dolu" && this.secili && !this.seciliKisi()) this.secili = null;
    this.taslakEsitle();
    cx.notify();
  }

  seciliKisi() {
    return this.model?.kisiler?.find((k) => k.ajan.address === this.secili) ?? null;
  }

  // Soru, görev ya da ajan değişince eski taslak yeni soruya taşınmaz.
  taslakEsitle() {
    const kisi = this.seciliKisi();
    const anahtar = taslakAnahtari(kisi?.soru, this.secili);
    if (anahtar === this.taslak) return;
    this.taslak = anahtar;
    this.yanit.set_value("");
  }

  terminalOku(cx) {
    const adres = this.secili;
    if (!adres || Date.now() - this.okumaZamani < OKUMA_ARALIGI) return;
    this.okumaZamani = Date.now();
    cx.spawn((cx) => this.oku(adres, (sonuc) => {
      if (!gorunur() || this.secili !== sonuc.adres || JSON.stringify(sonuc) === JSON.stringify(this.ekrandaki)) return;
      this.ekrandaki = sonuc;
      cx.notify();
    }));
  }

  sec(cx, adres) {
    if (this.secili !== adres) {
      this.secili = adres;
      this.ekrandaki = null;
      this.okumaZamani = -Infinity;
      this.taslakEsitle();
      if (adres) this.terminalOku(cx);
      else this.oku(null);
    }
    cx.notify();
  }

  gez(cx, yon) {
    // Yalnızca sahnede çizilenler; taşanlara "+N" ile ulaşılır.
    const gorulen = (this.model?.kisiler ?? [])
      .filter((k) => this.yerler.get(k.ajan.address)?.yer < KAPASITE && (!this.suzgec || k.durum === this.suzgec))
      .map((k) => k.ajan.address);
    if (!gorulen.length) return;
    const i = gorulen.indexOf(this.secili);
    this.tutamac.focus();
    this.sec(cx, gorulen[i < 0 ? 0 : (i + yon + gorulen.length) % gorulen.length]);
    // 1: seçili karakterin üstündeki görünmez çapa (sahneden sonraki çocuk).
    this.kaydir.scroll_to_item(1);
  }

  yanitGonder(cx, kisi, metin) {
    const { soru: kayit, ajan } = kisi;
    const id = `${kayit.yol}#${kayit.gorev.no}`;
    if (this.mesgul.has(id)) return;
    this.mesgul.add(id);
    this.yanitHata.delete(id);
    const gonderilen = { anahtar: taslakAnahtari(kayit, ajan.address), metin: this.yanit.value() };
    cx.spawn(async (cx) => {
      try {
        await soruYanitla(cx, this.erisim, kayit.yol, kayit.gorev, metin, ajan.address);
        if (taslakTemizlenir({ anahtar: this.taslak, metin: this.yanit.value() }, gonderilen)) this.yanit.set_value("");
      } catch (e) {
        this.yanitHata.set(id, String(e?.message ?? e));
      }
      this.mesgul.delete(id);
      cx.notify();
    });
    cx.notify();
  }

  // Yeri değişen karakter koridordan yürür. Adımlar .transition ile çizilir; script yalnızca adım
  // sonunda bir kez uyanır. İlk görünüş, ekrana dönüş ve oda düzeni değişimi yürümeden yerleşir.
  hareket(cx, adres, hedef) {
    let k = this.konumlar.get(adres);
    if (!k) {
      this.konumlar.set(adres, k = { x: hedef.x, y: hedef.y, hedef, sure: 0, yuruyor: false, sira: 0 });
      return k;
    }
    if (k.hedef.x === hedef.x && k.hedef.y === hedef.y) return k;
    const adimlar = yuruyusYolu(k, hedef);
    const sira = ++k.sira;
    k.hedef = hedef;
    const adim = (a) => {
      const sure = Math.round(Math.min(1500, Math.max(150, (Math.abs(a.x - k.x) + Math.abs(a.y - k.y)) / HIZ * 1000)));
      Object.assign(k, { x: a.x, y: a.y, sure, yuruyor: true });
    };
    if (!adimlar.length) {
      Object.assign(k, { x: hedef.x, y: hedef.y, yuruyor: false });
      return k;
    }
    adim(adimlar[0]);
    cx.spawn(async (cx) => {
      for (let i = 1; i <= adimlar.length; i++) {
        await cx.sleep(k.sure);
        // Ajan görünümden çıktı, sahne değişti ya da yeni yürüyüş başladı.
        if (this.konumlar.get(adres) !== k || k.sira !== sira) return;
        if (i < adimlar.length) adim(adimlar[i]);
        else k.yuruyor = false;
        cx.notify();
      }
    });
    return k;
  }

  sayiCubugu(kisiler) {
    const t = renk();
    const sayilar = durumSayilari(kisiler);
    const gosterilen = SUZGECLER.filter(([d]) => sayilar[d] || this.suzgec === d);
    return h_flex().flex_none().flex_wrap().items_center().gap(12)
      .when(!gosterilen.length, (el) => el.child(div().text_color(t.muted)
        .child("Açık ajan yok. Boş masaya tıklayıp görev ekleyebilirsin.")))
      .children(gosterilen.map(([durum, ad]) => {
        const basili = this.suzgec === durum;
        return Button.new(`ofis-suz-${durum}`).flex().items_center().gap(8).h(28).px(12).rounded(OLCU.kose)
          .border_1().border_color("#00000000").bg(t.surface).cursor_pointer().text_size(13)
          .text_color(t[durum] ?? t.muted).font_semibold()
          .when(basili, (el) => el.bg(t.selected))
          .hover((s) => s.bg(t.hover)).focus((s) => s.border_color(t.foreground))
          .selected(basili)
          .accessibility_label(`${sayilar[durum]} ajan ${ad}, ${basili ? "süzgeci kaldır" : "yalnızca bunları göster"}`)
          .on_click((_e, cx) => {
            this.suzgec = basili ? null : durum;
            cx.notify();
          })
          .child(durumNoktasi(durum))
          .child(`${sayilar[durum]} ${ad}`);
      }));
  }

  karakter(kisi, yer) {
    const t = renk();
    const { ajan, bolge, durum, yonetici } = kisi;
    const adres = ajan.address;
    const KAT = this.kat;
    const k = this.konumlar.get(adres);
    if (!k) return null;
    const temel = `adam-${programAraci(ajan.program) ?? "diger"}-${gorunum(adres)}`;
    const kare = (durus) => gorsel(KAT, `${temel}-${durus}`, 0, 0, 14 * KAT, 28 * KAT);
    const oynat = (id, el, period) => div().id(id).absolute().left(0).top(0).w(14 * KAT).h(28 * KAT)
      .loop("opacity", { from: 0, to: 1, period, easing: "linear" }).child(el);
    const calisiyor = !k.yuruyor && durum === "working" && bolge.startsWith("oda:");
    const durus = k.yuruyor ? "yuru-0" : calisiyor || bolge.startsWith("oda:") ? "masa" : bolge === "karsilama" ? "ayakta" : "on";
    const balon = durum === "blocked" ? "balon-soru" : durum === "done" ? "balon-bitti" : null;
    const secili = this.secili === adres;
    const isim = ajanAdi(ajan);
    const aralik = ORTAK_YER_ARALIGI[bolge];
    const etiketEn = (aralik ? 2 * aralik : 56) * KAT - 4;
    // Ortak odada aynı sıradaki iki etiket arasında iki yerlik mesafe var.
    const etiketY = aralik ? 27 * KAT + 1 + (yer % 2) * 16 : 28 * KAT + 2;
    const ad = `${programAdi(ajan)} ${isim}${yonetici ? ", yönetici" : ""}, ${kisi.projeAd}, ${DURUM_AD[durum]}`;

    const dugmesi = Button.new(`ofis-ajan-${adres}`).relative().w(14 * KAT + 2).h(28 * KAT + 2).rounded(4)
      .border_1().border_color(secili ? t.accent : "#00000000").cursor_pointer()
      .when(secili, (el) => el.bg(t.selected))
      .hover((s) => s.border_color(t.muted)).focus((s) => s.border_color(t.accent))
      .accessibility_label(ad).tooltip(ad)
      .on_click((_e, cx) => this.sec(cx, adres))
      .child(kare(durus));
    if (k.yuruyor) dugmesi.child(oynat(`ofis-adim-${adres}`, kare("yuru-1"), 280));
    else if (calisiyor) dugmesi.child(oynat(`ofis-yaz-${adres}`, kare("masa-yaz"), 640));
    if (yonetici) dugmesi.child(gorsel(KAT, "tac", 0, 0, 14 * KAT, 28 * KAT));

    const gecis = { duration: Math.max(1, k.sure), easing: "linear" };
    return div().id(`ofis-kisi-${adres}-${this.nesil}-${KAT}`).absolute()
      .left((k.x - 7) * KAT - 1).top((k.y - 27) * KAT - 1)
      .transition("left", gecis).transition("top", gecis)
      .when(Boolean(this.suzgec) && this.suzgec !== durum, (el) => el.opacity(0.3))
      .child(dugmesi)
      .when(!aralik || !k.yuruyor, (el) => el.child(h_flex().absolute()
        .left((14 * KAT + 2 - etiketEn) / 2).top(etiketY).w(etiketEn).justify_center()
        .child(div().max_w_full().truncate().rounded(4).px(4).text_size(12).line_height("16px")
          .font_medium().bg(durum === "blocked" ? t.blocked : secili ? t.accent : "#0a1315d9")
          .text_color(durum === "blocked" ? "#2b1206" : secili ? t.accent_foreground : t.foreground)
          .child(isim))))
      .when(Boolean(balon) && !k.yuruyor, (el) => el.child(gorsel(KAT, balon, 5, -13 * KAT, 10 * KAT, 12 * KAT)));
  }

  sahne(model) {
    const t = renk();
    const { liste, kisiler, yerler } = model;
    const KAT = this.kat;
    const N = liste.length;
    const odalar = liste.map((p) => p.yol);
    const sol = (i) => odaX(i, N) * KAT;
    const odaSayisi = Math.max(EN_AZ_ODA, liste.length);
    const sahne = div().relative().flex_none().w(odaSayisi * ODA_EN * KAT).h(SAHNE_BOY * KAT);

    for (let i = 0; i < odaSayisi; i++) {
      sahne.child(gorsel(KAT, "koridor", i * ODA_EN * KAT, 124 * KAT, ODA_EN * KAT, 16 * KAT));
      if (i < BOLGELER.length) {
        sahne.child(gorsel(KAT, BOLGELER[i][0], i * ODA_EN * KAT, 140 * KAT, ODA_EN * KAT, 86 * KAT));
      }
    }
    liste.forEach((p, i) => sahne.child(gorsel(KAT, `oda-${i % 4}`, sol(i), 0, ODA_EN * KAT, 124 * KAT)));

    // Çalışanı olmayan oda loş; çalışılan masanın ekranı yanar.
    liste.forEach((p, i) => {
      if (kisiler.some((k) => k.bolge === odaBolgesi(p.yol))) return;
      sahne.child(div().absolute().left(sol(i) + 2 * KAT).top(32 * KAT).w(124 * KAT).h(88 * KAT).bg(`${t.zemin}8c`));
    });
    for (const k of kisiler) {
      const yer = yerler.get(k.ajan.address);
      if (k.durum !== "working" || !k.bolge.startsWith("oda:") || yer.yer >= KAPASITE || this.konumlar.get(k.ajan.address)?.yuruyor) continue;
      const m = masaKonumu(odalar.indexOf(k.yol), yer.yer, N);
      sahne.child(div().id(`ofis-ekran-${k.ajan.address}-${KAT}`).absolute().left((m.x + 12) * KAT).top((m.y - 7) * KAT)
        .w(12 * KAT).h(7 * KAT).loop("opacity", { from: 0.45, to: 1, period: 1600 })
        .child(gorsel(KAT, "ekran", 0, 0, 12 * KAT, 7 * KAT)));
      sahne.child(div().absolute().left((m.x + 22) * KAT).top((m.y - 8) * KAT)
        .size(19 * KAT).rounded(9 * KAT).bg("#ffd28014"))
        .child(div().absolute().left((m.x + 26) * KAT).top((m.y - 5) * KAT)
          .size(12 * KAT).rounded(6 * KAT).bg("#ffd28022"))
        .child(div().absolute().left((m.x + 29) * KAT).top((m.y - 2) * KAT)
          .w(5 * KAT).h(3 * KAT).bg("#ffe2a6"));
    }

    const etiket = () => h_flex().absolute().items_center().h(16).px(4)
      .text_size(13).font_semibold().line_height("16px").text_color(t.foreground);
    const secili = model.secili;
    liste.forEach((p, i) => {
      sahne.child(Button.new(`ofis-oda-${p.yol}`).absolute().left(sol(i) + 6).top(4)
        .flex().items_center().h(16).max_w(ODA_EN * KAT - 12).px(4).rounded(4)
        .border_1().border_color("#00000000").cursor_pointer().text_size(13).font_semibold().line_height("16px").text_color(t.foreground)
        .hover((s) => s.border_color(t.muted)).focus((s) => s.border_color(t.accent))
        .accessibility_label(secili ? "Tüm projeleri göster" : `${p.ad} projesini seç`)
        .tooltip(secili ? "Tüm projeleri göster" : "Yalnızca bu projeyi göster")
        .on_click(() => projeSec(secili ? null : p.yol))
        .child(div().min_w_0().truncate().child(p.ad)));
      const bos = bosMasa(yerler, odaBolgesi(p.yol));
      if (bos === null) return;
      const m = masaKonumu(i, bos, N);
      sahne.child(Button.new(`ofis-masa-${p.yol}`).absolute().left(m.x * KAT).top((m.y - 8) * KAT)
        .flex().items_center().justify_center().w(36 * KAT).h(32 * KAT).rounded(4)
        .border_1().border_color("#00000000").cursor_pointer().text_size(20).text_color("#00000000")
        .hover((s) => s.text_color(t.accent).border_color(t.muted).bg(t.hover)).focus((s) => s.text_color(t.accent).border_color(t.accent))
        .accessibility_label(`${p.ad} için yeni görev: Görevler'e git`)
        .tooltip("Boş masa: Görevler'e git")
        .on_click(() => {
          projeSec(p.yol);
          ekranaGit("gorevler");
        })
        .child("+"));
    });
    BOLGELER.forEach(([, ad], i) => sahne.child(etiket().left(i * ODA_EN * KAT + 8).top(140 * KAT + 4).child(ad)));

    const tasanRozeti = (bolge, x, y) => {
      const adresler = tasanlar(yerler, bolge);
      if (!adresler.length) return;
      sahne.child(Button.new(`ofis-tasan-${bolge}`).absolute().left(x).top(y)
        .flex().items_center().h(20).px(8).rounded(4).bg(t.raised).border_1().border_color(t.border).cursor_pointer()
        .text_size(12).line_height("16px").text_color(t.foreground)
        .hover((s) => s.border_color(t.muted)).focus((s) => s.border_color(t.accent))
        .accessibility_label(`${adresler.length} ajan daha, sırayla göster`)
        // Her tık taşanlardan bir sonrakinin panelini açar.
        .on_click((_e, cx) => this.sec(cx, adresler[(adresler.indexOf(this.secili) + 1) % adresler.length]))
        .child(`+${adresler.length}`));
    };
    liste.forEach((p, i) => tasanRozeti(odaBolgesi(p.yol), sol(i) + ODA_EN * KAT - 48, 36 * KAT - 4));
    BOLGELER.forEach(([bolge], i) => tasanRozeti(bolge, (i + 1) * ODA_EN * KAT - 48, 140 * KAT + 4));

    const gorunenler = kisiler.filter((k) => yerler.get(k.ajan.address).yer < KAPASITE);
    // Aşağıdaki öndedir.
    gorunenler.sort((a, b) => konum(yerler.get(a.ajan.address), odalar).y - konum(yerler.get(b.ajan.address), odalar).y);
    for (const kisi of gorunenler) {
      const el = this.karakter(kisi, yerler.get(kisi.ajan.address).yer);
      if (el) sahne.child(el);
    }
    return sahne;
  }

  // Klavye seçimini görünür alana kaydırmak için: seçili karakterin hedef yerinde boş kutu.
  capa(model, en, boy) {
    const yer = model.yerler.get(this.secili);
    if (!yer) return div().absolute().left(0).top(0).w(1).h(1);
    const p = konum({ ...yer, yer: Math.min(yer.yer, KAPASITE - 1) }, model.liste.map((x) => x.yol));
    const x = Math.max(0, (this.sahneAlani.en - en) / 2);
    const y = Math.max(0, (this.sahneAlani.boy - boy) / 2);
    return div().absolute().left(x + (p.x - 7) * this.kat).top(y + (p.y - 27) * this.kat)
      .w(14 * this.kat).h(28 * this.kat);
  }

  soruBolumu(kisi) {
    const t = renk();
    const kayit = kisi.soru;
    const { gorev } = kayit;
    const id = `${kayit.yol}#${gorev.no}`;
    const kapali = this.mesgul.has(id);
    return v_flex().flex_none().gap(8).p(12).rounded(OLCU.kose).bg(t.blockbg).border_1().border_color(t.blocked)
      .child(div().font_medium().child(gorev.soru.metin))
      .child(h_flex().flex_wrap().gap(8).children(gorev.soru.secenekler.map((s, i) =>
        dugme(`ofis-yanit-${id}-${i}`, div().min_w_0().child(s), (cx) => this.yanitGonder(cx, kisi, s), { birincil: i === 0, kapali })
          .h_auto().min_h(OLCU.dugme).py(8).max_w_full().accessibility_label(s))))
      .child(h_flex().min_h(36).px(12).py(4).items_center().rounded(OLCU.kose).border_1().border_color(t.border).bg(t.zemin)
        .child(Input.new(this.yanit).flex_1().min_w_0()))
      .when(this.yanitHata.has(id), (el) => el.child(div().text_size(13).text_color(t.blocked).child(this.yanitHata.get(id))));
  }

  panel(kisi, altta) {
    const t = renk();
    const { ajan, gorev, soru, durum } = kisi;
    const okunan = this.ekrandaki?.adres === ajan.address ? this.ekrandaki : null;
    const not = (metin) => div().text_size(13).text_color(t.muted).child(metin);
    const kutu = v_flex().id("ofis-panel").flex_none().min_h(0).overflow_y_scrollbar();
    return (altta ? kutu.w_full().h(Math.min(PANEL_BOY, Math.floor(this.boyut.boy / 2))) : kutu.w(PANEL_EN).h_full())
      .gap(12).p(12).rounded(12).bg(t.raised).border_1().border_color(t.border)
      .child(h_flex().flex_none().items_center().justify_between().gap(8)
        .child(h_flex().flex_1().min_w_0().items_center().gap(8)
          .child(aracKaresi(programAraci(ajan.program)))
          .child(div().min_w_0().truncate().font_medium().child(ajanAdi(ajan))))
        .child(dugme("ofis-kapat", "Kapat", (cx) => this.sec(cx, null))))
      .child(v_flex().flex_none().gap(4)
        .child(not(`${programAdi(ajan)} · ${kisi.projeAd}${kisi.yonetici ? " · Yönetici" : ""}`))
        .child(not(gorev ? `T-${gorev.gorev.no} ${gorev.gorev.ad}` : "Göreve bağlı değil"))
        .child(durumNoktasi(durum, { yazili: true })))
      .child(v_flex().id("ofis-terminal").flex_none().min_h(96).p(8).rounded(OLCU.kose).bg(t.zemin)
        .overflow_hidden().font_family("JetBrains Mono").text_size(11).line_height("16px")
        .accessibility_label("Terminalin son satırları")
        .when(!okunan, (el) => el.child(not("Terminal okunuyor…")))
        .when(Boolean(okunan?.hata), (el) => el
          .child(div().text_color(t.blocked).child(`Terminal okunamadı. ${okunan.hata}`)))
        .when(Boolean(okunan && !okunan.hata && !okunan.satirlar.join("").trim()), (el) => el.child(not("Terminalde henüz çıktı yok.")))
        .children((okunan?.satirlar ?? []).map((s) => div().flex_none().h(16).whitespace_nowrap().child(s || " "))))
      .when(Boolean(soru), (el) => el.child(this.soruBolumu(kisi)))
      .when(!soru && durum === "blocked", (el) => el.child(not("Panoda soru yok. Yanıtı terminalde ver.")))
      .child(dugme("ofis-terminale-git", ajan.ac === ajan.address ? "Terminali aç" : "Başlatan terminali aç",
        () => terminaleGit(ajan), { birincil: !soru }));
  }

  render(cx) {
    const t = renk();
    // Ekran ve pencere görünürlüğü burada okunur: değişince render, o da döngüyü başlatır.
    this.baslat(cx);
    const kok = v_flex().id("ofis").size_full().min_w_0().min_h(0).px(SAHNE_KENAR).pt(12).pb(SAHNE_KENAR).gap(12)
      .text_size(14).line_height(1.5).text_color(t.foreground)
      .on_size_change(({ width, height }, cx) => {
        const en = Math.round(width / settings().zoom);
        const boy = Math.round(height / settings().zoom);
        if (en === this.boyut.en && boy === this.boyut.boy) return;
        this.boyut = { en, boy };
        cx.notify();
      });
    const model = this.model;
    if (!model || model.durum === "loading") return kok.child(iskelet());
    if (model.durum === "unavailable") {
      return kok.child(mesaj("Ofis açılamadı", "Herdr çalışıyor mu, kontrol et.", { hata: true }));
    }
    if (model.durum === "bos") {
      return kok.child(mesaj("Ofis boş", "Bir proje ekleyip görev başlatınca ajanlar masalarına oturur.", {
        eylem: dugme("ofis-yeni-proje", "Yeni proje ekle", () => yeniProjeAc(), { birincil: true }),
      }));
    }

    const sahneEn = Math.max(EN_AZ_ODA, model.liste.length) * ODA_EN;
    const kisi = this.seciliKisi();
    const icEn = this.boyut.en - 2 * SAHNE_KENAR;
    // Yanda panel, en küçük (2 kat) üç odalık sahneye yer kalıyorsa.
    const panelYanda = icEn - PANEL_EN - ARA >= EN_AZ_ODA * ODA_EN * 2;
    const altta = Boolean(kisi) && !panelYanda;
    const olcekEni = icEn - (panelYanda ? PANEL_EN + ARA : 0);
    const olcekBoyu = this.boyut.boy - 12 - SAHNE_KENAR - UST_BOY;
    this.kat = olcek(sahneEn, olcekEni, olcekBoyu);

    if (model.hatalar.length) {
      kok.child(mesaj("Bir pano açılamadı", model.hatalar.map((h) => h.mesaj).join(" "), { hata: true }).flex_none());
    }
    const sahnePx = sahneEn * this.kat;
    const boyPx = SAHNE_BOY * this.kat;
    const govde = altta ? v_flex() : h_flex().items_start();
    return kok.child(this.sayiCubugu(model.kisiler))
      .child(govde.flex_1().min_h(0).min_w_0().gap(ARA)
        .child(div().id("ofis-kaydir").relative().flex_1().min_w_0().min_h(0)
          .when(altta, (el) => el.w_full())
          .when(!altta, (el) => el.h_full())
          .overflow_scrollbar().track_scroll(this.kaydir).track_focus(this.tutamac)
          .on_size_change(({ width, height }, cx) => {
            const zoom = settings().zoom;
            const en = width / zoom;
            const boy = height / zoom;
            if (en === this.sahneAlani.en && boy === this.sahneAlani.boy) return;
            this.sahneAlani = { en, boy };
            if (this.secili) this.kaydir.scroll_to_item(1);
            cx.notify();
          })
          .on_key_down((e, cx) => {
            if (e.key === "left" || e.key === "up") this.gez(cx, -1);
            else if (e.key === "right" || e.key === "down") this.gez(cx, 1);
            else if (e.key === "escape") this.sec(cx, null);
            else return;
            cx.stop_propagation();
          })
          .child(h_flex().w_full().h_full().min_w(sahnePx).min_h(boyPx).items_center().justify_center()
            .child(this.sahne(model)))
          .child(this.capa(model, sahnePx, boyPx)))
        .when(Boolean(kisi), (el) => el.child(this.panel(kisi, altta))));
  }
}
