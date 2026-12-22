import { m } from "../cekirdek/dil.js";
import { div, PathBuilder } from "gpui-kit";
import { Button, h_flex, v_flex } from "gpui-base";
import { gecenKotaYuzdesi } from "../cekirdek/kota.js";
import { dolguRengi, gorunenYuzde, halkaNoktalari, halkaNoktasi } from "../cekirdek/kullanim-ayar.js";
import { karsitlik } from "../cekirdek/temalar.js";
import { kullanimAyari } from "./ayarlar.js";
import { kotaDurumu, kullanimYenilenmeSozu, olcumYasi, olcumZamani, sinirDolu, sureOnce, yenilenmeGecti } from "../cekirdek/sure.js";
import { kotaOkunuyor, kotaVerisi, kotaYenile } from "./kota-veri.js";
import { aracKaresi, baslik, ikon, kose, mesaj } from "./parcalar.js";
import { ARAC_AD, KOTA_AD, renk } from "./tema.js";

export function kotaNotu(metin, uyari = false) {
  const t = renk();
  return div().text_size(13).text_color(uyari ? t.blocked : t.muted).child(metin);
}

export const kotaAltBaslik = (metin) => div().text_size(14).line_height("20px").font_medium()
  .text_color(renk().foreground).child(metin);

// "Kalan"da dolgu ve geçen süre çizgisi de tersine döner.
const cevir = (deger, ayar) => (Number.isFinite(deger) && ayar.goster === "kalan" ? 100 - deger : deger);

function cubuk(yuzde, renkDolgu, isaret) {
  const t = renk();
  const oran = (deger) => `${Math.min(100, Math.max(0, deger))}%`;
  return div().relative().h(8).flex_1().min_w_0().rounded(4).bg(t.track)
    .when(Number.isFinite(yuzde), (el) => el.child(div().h_full().w(oran(yuzde)).rounded(4).bg(renkDolgu)))
    .when(Number.isFinite(isaret), (el) => el.child(div().absolute().top(-4).left(oran(isaret))
      .w(2).h(16).rounded(1).bg(t.foreground)));
}

const HALKA_BOYU = 64;

// Yol kutunun yüzdesiyle çizilir; 45 yarıçap 6 px'lik çizgiyle kutuya sığar.
function halka(yuzde, renkDolgu, isaret) {
  const t = renk();
  const yuzdeli = ([x, y]) => [`${x}%`, `${y}%`];
  const ciz = (noktalar, kalinlik, c) => {
    const yol = PathBuilder.stroke(kalinlik).move_to(...yuzdeli(noktalar[0]));
    for (const nokta of noktalar.slice(1)) yol.line_to(...yuzdeli(nokta));
    return window.paint_path(yol.build(), c).absolute().top(0).left(0).size_full();
  };
  const dolu = Number.isFinite(yuzde) ? halkaNoktalari(yuzde, 45) : [];
  const kutu = div().relative().size(HALKA_BOYU).flex_none().child(ciz(halkaNoktalari(100, 45), 6, t.track));
  if (dolu.length) kutu.child(ciz(dolu, 6, renkDolgu));
  if (Number.isFinite(isaret)) {
    kutu.child(ciz([halkaNoktasi(isaret / 100, 37), halkaNoktasi(isaret / 100, 50)], 2, t.foreground));
  }
  return kutu;
}

/** Halka biçimi: sınırlar yan yana, notlar altlarında tam genişlikte. girdiler: [{ pencere, arac, ad? }] */
export function halkaGrubu(girdiler, olcum, simdi, kisa, ayar = kullanimAyari()) {
  const t = renk();
  const halkalar = h_flex().gap(16).flex_wrap().items_start();
  const notlar = v_flex().min_w_0();
  for (const { pencere, arac, ad = m(pencere.id === "hafta" ? "Hafta" : "5 saat") } of girdiler) {
    const { gecti, dolu, haber, seviye } = kotaDurumu(pencere, olcum, simdi, ayar);
    const dolgu = gecti ? t.muted : dolguRengi(ayar, seviye, t.accent, t[arac]);
    const sayi = gorunenYuzde(pencere.yuzde, ayar.goster);
    const gecen = !ayar.gecenCizgi || gecti || dolu ? null : gecenKotaYuzdesi(pencere, simdi);
    halkalar.child(v_flex().flex_none().items_center().gap(4)
      .accessibility_label(sayi === null ? m("{ad}: bilinmiyor", { ad })
        : m(ayar.goster === "kalan" ? "{ad}: %{n} kaldı" : "{ad}: %{n} kullanıldı", { ad, n: sayi }))
      .child(div().relative().size(HALKA_BOYU)
        .child(halka(cevir(pencere.yuzde, ayar), dolgu, cevir(gecen, ayar)))
        .child(div().absolute().top(0).left(0).size_full().flex().items_center().justify_center()
          .font_semibold().text_size(15).line_height("20px")
          .text_color(gecti ? t.muted : seviye === "kritik" ? kritikYazi(ayar) : t.foreground)
          .child(sayi === null ? "—" : m("%{n}", { n: sayi }))))
      .child(kotaNotu(ad).line_height("20px")));
    const not = kisa ? [haber] : [dolu && !gecti ? m("Sınır doldu.") : null,
      ayar.yenilenme ? kullanimYenilenmeSozu(pencere.yenilenme, simdi) : null];
    const metin = not.filter(Boolean).join(" ");
    if (metin) notlar.child(kotaNotu(`${ad}: ${metin}`).line_height("20px"));
  }
  return v_flex().flex_none().w_full().gap(4).child(halkalar).child(notlar);
}

// Seçilen kritik renk zeminde okunmuyorsa yazı normal renkte kalır.
export function kritikYazi(ayar) {
  const t = renk();
  return karsitlik(ayar.renkler.kritik, t.zemin) >= 4.5 ? ayar.renkler.kritik : t.foreground;
}

function kotaSatiri(ayar, ad, yuzde, dolgu, genislik, { seviye = "normal", isaret, eski = false, sure = false } = {}) {
  const t = renk();
  const sayi = gorunenYuzde(yuzde, ayar.goster);
  const gorunen = cevir(yuzde, ayar);
  const cizgi = cevir(isaret, ayar);
  return h_flex().h(genislik === 44 ? 24 : 20).items_center().gap(12)
    .accessibility_label(sayi === null ? m("{ad}: bilinmiyor", { ad })
      : m(ayar.goster === "kalan" ? "{ad}: %{n} kaldı" : sure ? "{ad}: %{n} geçti" : "{ad}: %{n} kullanıldı", { ad, n: sayi }))
    .child(kotaNotu(ad).w(genislik).flex_none())
    .child(ayar.bicim === "sayi" ? div().flex_1().min_w_0() : cubuk(gorunen, dolgu, cizgi))
    .child(div().w(40).flex_none().text_right().font_semibold().text_size(13)
      .text_color(eski ? t.muted : seviye === "kritik" ? kritikYazi(ayar) : t.foreground)
      .child(sayi === null ? "—" : m("%{n}", { n: sayi })));
}

export function kotaSiniri(pencere, olcum, simdi, kisa, arac, ayar = kullanimAyari()) {
  const t = renk();
  const { gecti, dolu, haber, seviye } = kotaDurumu(pencere, olcum, simdi, ayar);
  const dolgu = gecti ? t.muted : dolguRengi(ayar, seviye, t.accent, t[arac]);
  const gecen = gecenKotaYuzdesi(pencere, simdi);
  if (!kisa) {
    return v_flex().gap(4).flex_none()
      .child(kotaAltBaslik(m(KOTA_AD[pencere.id])).text_size(13))
      .when(ayar.gecenCizgi, (el) => el.child(kotaSatiri(ayar, m(ayar.goster === "kalan" ? "Kalan süre" : "Geçen süre"),
        gecen, t.muted, 80, { sure: true })))
      .child(kotaSatiri(ayar, m("Kota"), pencere.yuzde, dolgu, 80, { seviye, eski: gecti }))
      .child(h_flex().gap(4).flex_wrap()
        .when(dolu && !gecti, (el) => el.child(kotaNotu(m("Sınır doldu.")).line_height("20px")))
        .when(ayar.yenilenme, (el) => el.child(kotaNotu(kullanimYenilenmeSozu(pencere.yenilenme, simdi)).line_height("20px"))));
  }
  return v_flex().flex_none()
    .child(kotaSatiri(ayar, m(pencere.id === "hafta" ? "Hafta" : "5 saat"), pencere.yuzde,
      dolgu, 44, { seviye, isaret: !ayar.gecenCizgi || gecti || dolu ? null : gecen, eski: gecti }))
    .when(Boolean(haber), (el) => el.child(kotaNotu(haber).pl(56).line_height("20px")));
}

export function kotaBasligi(ekran, ad, simdi = Date.now()) {
  const t = renk();
  const kapali = kotaOkunuyor();
  const yenile = () => kotaYenile(ekran, true);
  const olcumler = (kotaVerisi().araclar ?? []).flatMap((arac) => {
    const zaman = arac.sonIyi?.veriZamani;
    const yas = olcumYasi(zaman, simdi, null);
    return yas ? [`${arac.ad ?? ARAC_AD[arac.id]}: ${yas}`] : [];
  });
  const ipucu = [m("Yenile"), ...olcumler].join(" · ");
  const denetim = Button.new("kota-yenile").w(24).h(ekran === "kullanim" ? 20 : 24).flex_none().flex().items_center().justify_center().rounded(kose("cip"))
    .accessibility_label(m("Yenile")).tooltip(ipucu).text_color(t.foreground).disabled(kapali)
    .when(kapali, (el) => el.opacity(0.45))
    .when(!kapali, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).focus((s) => s.bg(t.selected)))
    .on_click(yenile).child(ikon("yenile", 14));
  return h_flex().flex_none().items_center().justify_between().gap(8)
    .child(baslik(kullanimAyari().goster === "kalan" ? m("Kalan kullanım") : ad))
    .child(denetim);
}

export function kotaKaydi(arac, hata) {
  return {
    eski: Boolean(hata || arac.durum === "hata"),
    kayit: arac.durum === "tamam" || arac.durum === "hata" ? arac.sonIyi : null,
  };
}

export function kotaIcerigi(simdi, kisa, sutun = false) {
  const veri = kotaVerisi();
  const t = renk();
  const govde = v_flex().gap(16);
  if (veri.hata) govde.child(mesaj(m("Kota okunamadı"), veri.hata, { hata: true }));
  if (!veri.araclar) {
    if (!veri.hata) govde.child(kotaNotu(m("Kota okunuyor…")));
    return govde;
  }
  if (!veri.araclar.length) {
    return govde.child(mesaj(m("Kullanım verisi yok"), m("Bir aracı çalıştırıp Yenile’ye bas.")));
  }
  const ayar = kullanimAyari();
  const araclar = veri.araclar.filter((arac) => ayar.araclar.includes(arac.id));
  if (!araclar.length) {
    return govde.child(mesaj(m("Gösterilecek araç yok"), m("Paddock ayarlarının Kullanım sekmesinden bir araç seç.")));
  }

  const liste = (sutun ? h_flex().items_start() : v_flex()).gap(kisa ? 20 : 32);
  for (const arac of araclar) {
    const { eski, kayit: veriKaydi } = kotaKaydi(arac, veri.hata);
    const yas = olcumYasi(veriKaydi?.veriZamani, simdi);
    const kart = v_flex().gap(4).min_w_0()
      .when(sutun, (el) => el.flex_1())
      .child(h_flex().items_center().gap(8).flex_wrap()
        .child(aracKaresi(arac.id)).child(kotaAltBaslik(arac.ad ?? ARAC_AD[arac.id]))
        .when(Boolean(yas), (el) => el.child(kotaNotu(yas).text_size(12).line_height("16px"))));
    if (arac.durum === "hata") {
      kart.child(kotaNotu(m(arac.mesaj ?? "Kota okunamadı. Yenile’ye bas."), true));
    }
    if (veriKaydi) {
      const olcum = olcumZamani(veriKaydi, simdi);
      if (ayar.bicim === "halka") {
        kart.child(halkaGrubu(veriKaydi.pencereler.map((pencere) => ({ pencere, arac: arac.id })),
          olcum, simdi, kisa, ayar));
      } else veriKaydi.pencereler.forEach((pencere, i) => {
        const sinir = kotaSiniri(pencere, olcum, simdi, kisa, arac.id, ayar);
        kart.child(sinir.when(!kisa && i > 0, (el) => el.mt(12)));
      });
      if (!kisa) kart.pb(16);
      if (eski) kart.child(kotaNotu(m("Son başarılı okuma {sure}.", { sure: sureOnce(veriKaydi.okundu, simdi) })));
    } else if (arac.durum !== "hata") {
      kart.child(kotaNotu(arac.kurulu === false ? m("{ad} kurulu değil.", { ad: arac.ad })
        : m(arac.mesaj ?? "Kullanım verisi yok. Aracı çalıştırıp Yenile’ye bas.")));
    }
    liste.child(kart);
  }
  govde.child(liste);
  if ((kisa || ayar.bicim === "halka") && ayar.gecenCizgi && ayar.bicim !== "sayi" && araclar.some((arac) => kotaKaydi(arac, veri.hata).kayit?.pencereler.some((p) =>
    !sinirDolu(p.yuzde) && Number.isFinite(p.yenilenme) && !yenilenmeGecti(p.yenilenme, simdi)))) {
    govde.child(h_flex().items_center().gap(8)
      .child(div().w(2).h(12).bg(t.foreground)).child(kotaNotu(m(ayar.goster === "kalan" ? "Çizgi, kalan süreyi gösterir" : "Çizgi, geçen süreyi gösterir"))));
  }
  return govde;
}
