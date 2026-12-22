import { div } from "gpui-kit";
import { Button, h_flex, v_flex } from "gpui-base";
import { gecenKotaYuzdesi, tahmin } from "../cekirdek/kota.js";
import { olcumYasi, olcumZamani, sinirDolu, sure, sureOnce, tahminSozu, yenilenmeGecti, yenilenmeSozu } from "../cekirdek/sure.js";
import { kotaOkunuyor, kotaVerisi, kotaYenile } from "./kota-veri.js";
import { aracKaresi, baslik, dugme, ikon, kotaCubugu, mesaj } from "./parcalar.js";
import { ARAC_AD, KOTA_AD, OLCU, renk } from "./tema.js";

export function kotaNotu(metin, uyari = false) {
  const t = renk();
  return div().text_size(13).text_color(uyari ? t.blocked : t.muted).child(metin);
}

function kotaSiniri(pencere, olcum, simdi, kisa) {
  const t = renk();
  const dolu = sinirDolu(pencere.yuzde);
  const gecti = yenilenmeGecti(pencere.yenilenme, simdi);
  const yenilenme = yenilenmeSozu(pencere.yenilenme, simdi);
  const ongoru = dolu || gecti ? null : tahmin(pencere, olcum);
  const yuksek = !gecti && pencere.yuzde > 80;
  const uyari = yuksek || ongoru?.asiyor;
  const haber = !gecti && (dolu || ongoru.asiyor) ? tahminSozu(pencere, ongoru, simdi)
    : yuksek ? "Kullanım %80’i geçti." : null;
  const baslik = KOTA_AD[pencere.id];
  const kalan = pencere.yenilenme > simdi ? sure(pencere.yenilenme - simdi)
    : gecti ? yenilenme : "Süre bilinmiyor";
  const ad = kisa ? `${pencere.id === "hafta" ? "Hafta" : "5 saat"} · ${kalan}` : baslik;
  const cubuk = kotaCubugu(dolu ? 100 : pencere.yuzde, gecenKotaYuzdesi(pencere, simdi), uyari);
  return v_flex().gap(4).flex_none()
    .child(h_flex().justify_between().gap(4)
      .child(kotaNotu(ad).line_height("16px"))
      .child(div().font_medium().text_size(13).line_height("16px")
        .text_color(uyari ? t.blocked : t.foreground).child(`%${Math.round(pencere.yuzde)}`)))
    .child(cubuk)
    .when(!kisa && (gecti || !dolu), (el) => el.child(kotaNotu(yenilenme)))
    .when(Boolean(haber), (el) => el.child(kisa
      ? kotaNotu(haber, true).line_height("16px").truncate().tooltip(haber)
      : kotaNotu(haber, true)))
    .when(!kisa && !gecti && !haber, (el) => el.child(kotaNotu(tahminSozu(pencere, ongoru, simdi))));
}

export function kotaBasligi(ekran, ad) {
  const t = renk();
  const kapali = kotaOkunuyor();
  const yenile = () => kotaYenile(ekran, true);
  const denetim = ekran === "terminal"
    ? Button.new("kota-yenile").size(28).flex_none().flex().items_center().justify_center().rounded(4)
      .accessibility_label("Yenile").tooltip("Yenile").text_color(t.foreground).disabled(kapali)
      .when(kapali, (el) => el.opacity(0.45))
      .when(!kapali, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).focus((s) => s.bg(t.selected)))
      .on_click(yenile).child(ikon("yenile"))
    : dugme("kota-yenile", "Yenile", yenile, { kapali });
  return h_flex().flex_none().items_center().justify_between().gap(8)
    .child(baslik(ad))
    .child(denetim);
}

export function kotaIcerigi(simdi, kisa, grafik, sutun = false) {
  const veri = kotaVerisi();
  const t = renk();
  const govde = v_flex().gap(kisa ? 8 : 16);
  if (veri.hata) govde.child(mesaj("Kota okunamadı", veri.hata, { hata: true }));
  if (!veri.araclar) {
    if (!veri.hata) govde.child(kotaNotu("Kota okunuyor…"));
    return govde;
  }
  if (!veri.araclar.length) {
    return govde.child(mesaj("Kullanım verisi yok", "Bir aracı çalıştırıp Yenile’ye bas."));
  }

  const liste = (sutun ? h_flex().items_start() : v_flex()).gap(kisa ? 8 : 16);
  for (const arac of veri.araclar) {
    const eski = Boolean(veri.hata || arac.durum === "hata");
    const veriKaydi = arac.durum === "tamam" || eski ? arac.sonIyi : null;
    const yas = olcumYasi(veriKaydi?.veriZamani, simdi);
    const kart = v_flex().gap(kisa ? 4 : 12).min_w_0()
      .when(sutun, (el) => el.flex_1())
      .when(!kisa, (el) => el.p(16).rounded(OLCU.kose).border_1().border_color(t.border))
      .child(h_flex().items_center().gap(8).flex_wrap()
        .child(aracKaresi(arac.id)).child(baslik(arac.ad ?? ARAC_AD[arac.id]).line_height("20px"))
        .when(Boolean(yas), (el) => el.child(kotaNotu(yas).text_size(12).line_height("16px"))));
    if (arac.durum === "hata") {
      kart.child(kotaNotu(arac.mesaj ?? "Kota okunamadı. Yenile’ye bas.", true));
    }
    if (veriKaydi) {
      const olcum = olcumZamani(veriKaydi, simdi);
      for (const pencere of veriKaydi.pencereler) kart.child(kotaSiniri(pencere, olcum, simdi, kisa));
      if (eski) kart.child(kotaNotu(`Son başarılı okuma ${sureOnce(veriKaydi.okundu, simdi)}.`));
      if (grafik) {
        const hafta = veriKaydi.pencereler.find((pencere) => pencere.id === "hafta");
        if (!sinirDolu(hafta?.yuzde)) kart.child(grafik(veriKaydi.id, hafta, veri.gecmis ?? [], olcum, simdi));
      }
    } else if (arac.durum !== "hata") {
      kart.child(kotaNotu(arac.kurulu === false ? `${arac.ad} kurulu değil.`
        : arac.mesaj ?? "Kullanım verisi yok. Aracı çalıştırıp Yenile’ye bas."));
    }
    liste.child(kart);
  }
  govde.child(liste);
  if (!kisa && veri.araclar.some((arac) => arac.durum === "tamam" || arac.sonIyi && (arac.durum === "hata" || veri.hata))) {
    govde.child(kotaNotu("Çubukların üstündeki ince çizgi geçen süreyi gösterir."));
  }
  if (!kisa && veri.gecmisHatasi) govde.child(kotaNotu(veri.gecmisHatasi, true));
  return govde;
}
