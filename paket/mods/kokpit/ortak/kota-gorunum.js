import { div } from "gpui-kit";
import { Button, h_flex, v_flex } from "gpui-base";
import { gecenKotaYuzdesi } from "../cekirdek/kota.js";
import { kotaDurumu, kullanimYenilenmeSozu, olcumYasi, olcumZamani, sinirDolu, sureOnce, yenilenmeGecti } from "../cekirdek/sure.js";
import { kotaOkunuyor, kotaVerisi, kotaYenile } from "./kota-veri.js";
import { aracKaresi, baslik, ikon, mesaj } from "./parcalar.js";
import { ARAC_AD, KOTA_AD, renk } from "./tema.js";

export function kotaNotu(metin, uyari = false) {
  const t = renk();
  return div().text_size(13).text_color(uyari ? t.blocked : t.muted).child(metin);
}

export const kotaAltBaslik = (metin) => div().text_size(14).line_height("20px").font_medium()
  .text_color(renk().foreground).child(metin);

function cubuk(yuzde, renkDolgu, isaret) {
  const t = renk();
  const oran = (deger) => `${Math.min(100, Math.max(0, deger))}%`;
  return div().relative().h(8).flex_1().min_w_0().rounded(4).bg(t.track)
    .when(Number.isFinite(yuzde), (el) => el.child(div().h_full().w(oran(yuzde)).rounded(4).bg(renkDolgu)))
    .when(Number.isFinite(isaret), (el) => el.child(div().absolute().top(-4).left(oran(isaret))
      .w(2).h(16).rounded(1).bg(t.foreground)));
}

function kotaSatiri(ad, yuzde, dolgu, genislik, { uyari = false, isaret, eski = false } = {}) {
  const t = renk();
  return h_flex().h(genislik === 44 ? 24 : 20).items_center().gap(12)
    .child(kotaNotu(ad).w(genislik).flex_none())
    .child(cubuk(yuzde, dolgu, isaret))
    .child(div().w(40).flex_none().text_right().font_semibold().text_size(13)
      .text_color(eski ? t.muted : uyari ? t.blocked : t.foreground).child(Number.isFinite(yuzde) ? `%${Math.round(yuzde)}` : "—"));
}

function kotaSiniri(pencere, olcum, simdi, kisa) {
  const t = renk();
  const { gecti, dolu, haber, uyari } = kotaDurumu(pencere, olcum, simdi);
  const dolgu = gecti ? t.muted : uyari ? t.blocked : t.accent;
  const gecen = gecenKotaYuzdesi(pencere, simdi);
  if (!kisa) {
    const sicak = !gecti && (dolu || (gecen === null ? uyari : pencere.yuzde > gecen));
    const yenilenme = kullanimYenilenmeSozu(pencere.yenilenme, simdi);
    return v_flex().gap(4).flex_none()
      .child(kotaAltBaslik(KOTA_AD[pencere.id]).text_size(13))
      .child(kotaSatiri("Geçen süre", gecen, t.muted, 80))
      .child(kotaSatiri("Kota", pencere.yuzde, gecti ? t.muted : sicak ? t.blocked : t.accent, 80, { uyari: sicak, eski: gecti }))
      .child(h_flex().gap(4).flex_wrap()
        .when(dolu && !gecti, (el) => el.child(kotaNotu("Sınır doldu.", true).line_height("20px")))
        .child(kotaNotu(yenilenme).line_height("20px")));
  }
  return v_flex().flex_none()
    .child(kotaSatiri(pencere.id === "hafta" ? "Hafta" : "5 saat", pencere.yuzde,
      dolgu, 44, { uyari, isaret: gecti || dolu ? null : gecen, eski: gecti }))
    .when(Boolean(haber), (el) => el.child(kotaNotu(haber, uyari).pl(56).line_height("20px")));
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
  const ipucu = ["Yenile", ...olcumler].join(" · ");
  const denetim = Button.new("kota-yenile").w(24).h(ekran === "kullanim" ? 20 : 24).flex_none().flex().items_center().justify_center().rounded(4)
    .accessibility_label("Yenile").tooltip(ipucu).text_color(t.foreground).disabled(kapali)
    .when(kapali, (el) => el.opacity(0.45))
    .when(!kapali, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).focus((s) => s.bg(t.selected)))
    .on_click(yenile).child(ikon("yenile", 14));
  return h_flex().flex_none().items_center().justify_between().gap(8)
    .child(baslik(ad))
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
  if (veri.hata) govde.child(mesaj("Kota okunamadı", veri.hata, { hata: true }));
  if (!veri.araclar) {
    if (!veri.hata) govde.child(kotaNotu("Kota okunuyor…"));
    return govde;
  }
  if (!veri.araclar.length) {
    return govde.child(mesaj("Kullanım verisi yok", "Bir aracı çalıştırıp Yenile’ye bas."));
  }

  const liste = (sutun ? h_flex().items_start() : v_flex()).gap(kisa ? 20 : 32);
  for (const arac of veri.araclar) {
    const { eski, kayit: veriKaydi } = kotaKaydi(arac, veri.hata);
    const yas = olcumYasi(veriKaydi?.veriZamani, simdi);
    const kart = v_flex().gap(4).min_w_0()
      .when(sutun, (el) => el.flex_1())
      .child(h_flex().items_center().gap(8).flex_wrap()
        .child(aracKaresi(arac.id)).child(kotaAltBaslik(arac.ad ?? ARAC_AD[arac.id]))
        .when(Boolean(yas), (el) => el.child(kotaNotu(yas).text_size(12).line_height("16px"))));
    if (arac.durum === "hata") {
      kart.child(kotaNotu(arac.mesaj ?? "Kota okunamadı. Yenile’ye bas.", true));
    }
    if (veriKaydi) {
      const olcum = olcumZamani(veriKaydi, simdi);
      veriKaydi.pencereler.forEach((pencere, i) => {
        const sinir = kotaSiniri(pencere, olcum, simdi, kisa);
        kart.child(sinir.when(!kisa && i > 0, (el) => el.mt(12)));
      });
      if (!kisa) kart.pb(16);
      if (eski) kart.child(kotaNotu(`Son başarılı okuma ${sureOnce(veriKaydi.okundu, simdi)}.`));
    } else if (arac.durum !== "hata") {
      kart.child(kotaNotu(arac.kurulu === false ? `${arac.ad} kurulu değil.`
        : arac.mesaj ?? "Kullanım verisi yok. Aracı çalıştırıp Yenile’ye bas."));
    }
    liste.child(kart);
  }
  govde.child(liste);
  if (kisa && veri.araclar.some((arac) => kotaKaydi(arac, veri.hata).kayit?.pencereler.some((p) =>
    !sinirDolu(p.yuzde) && Number.isFinite(p.yenilenme) && !yenilenmeGecti(p.yenilenme, simdi)))) {
    govde.child(h_flex().items_center().gap(8)
      .child(div().w(2).h(12).bg(t.foreground)).child(kotaNotu("Çizgi, geçen süreyi gösterir")));
  }
  return govde;
}
