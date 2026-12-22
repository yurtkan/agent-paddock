import { m } from "../cekirdek/dil.js";
import { div, PathBuilder } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { settings, window as herdrPenceresi } from "herdr";
import { bitenGorevGunleri, yazanSayaci } from "../cekirdek/kullanim.js";
import { ARACLAR } from "../cekirdek/ozet.js";
import { haftalikNoktalar, tahmin } from "../cekirdek/kota.js";
import { olcumZamani, kotaDurumu, sinirDolu, sure, yenilenmeGecti } from "../cekirdek/sure.js";
import { dolguRengi, gorunenYuzde } from "../cekirdek/kullanim-ayar.js";
import { kullanimAyari } from "../ortak/ayarlar.js";
import { kotaIzle, kotaVerisi } from "../ortak/kota-veri.js";
import { kotaAltBaslik, kotaBasligi, kotaIcerigi, kotaKaydi, kotaNotu, kritikYazi } from "../ortak/kota-gorunum.js";
import { PanoErisim } from "../ortak/pano.js";
import { aracKaresi, baslik, camAcik, camBolum, iskelet, mesaj, sayfaDolgusu } from "../ortak/parcalar.js";
import { etkinEkran, listeDurumu, projeler, seciliProje } from "../ortak/proje.js";
import { ARAC_AD, OLCU, renk } from "../ortak/tema.js";

const GUN_ADLARI = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];

function haftalikGrafik(arac, hafta, gecmis, olcum, simdi, eski, ayar) {
  const t = renk();
  const kalan = ayar.goster === "kalan";
  const { seviye } = kotaDurumu(hafta, olcum, simdi, ayar);
  const gecti = yenilenmeGecti(hafta.yenilenme, simdi);
  const ongoru = gecti ? null : tahmin(hafta, olcum);
  const son = ongoru?.tahminYuzde ?? null;
  const ad = arac.ad ?? ARAC_AD[arac.id];
  const baslik = h_flex().items_center().gap(8)
    .child(aracKaresi(arac.id))
    .child(h_flex().flex_wrap().gap(4)
      .child(kotaAltBaslik(son === null ? ad : m("{ad}: yenilenene kadar tahmin", { ad })))
      .when(son !== null, (el) => el.child(kotaAltBaslik(m("%{n}", { n: gorunenYuzde(son, ayar.goster) }))
        .text_color(seviye === "kritik" ? kritikYazi(ayar) : t.foreground)))
      .when(eski || gecti, (el) => el.child(kotaNotu(m("Eski ölçüm")))));
  const govde = v_flex().flex_1().min_w_0().gap(8).child(baslik);
  const noktalar = Number.isFinite(hafta.yenilenme) ? haftalikNoktalar(gecmis, arac.id, hafta, olcum) : [];
  if (noktalar.length < 2 || noktalar.at(-1)[0] !== olcum) return govde.child(kotaNotu(m("Geçmiş birikiyor")));

  const baslangic = hafta.yenilenme - hafta.pencereDk * 60_000;
  const ustSinir = Math.max(110, son ?? 0, ...noktalar.map(([, yuzde]) => yuzde));
  const x = (zaman) => `${100 * (zaman - baslangic) / (hafta.yenilenme - baslangic)}%`;
  // "Kalan"da grafik dikey olarak çevrilir: sınır çizgisi altta kalır.
  const y = (yuzde) => `${kalan ? 1 + 98 * yuzde / ustSinir : 99 - 98 * yuzde / ustSinir}%`;
  const ciz = (yol, renk) => window.paint_path(yol.build(), renk).absolute().top(0).left(0).size_full();
  const sinir = PathBuilder.stroke(2).dash_array([2, 4]).move_to("0%", y(100)).line_to("100%", y(100));
  const [ilkZaman, ilkYuzde] = noktalar[0];
  const gercek = PathBuilder.stroke(2).move_to(x(ilkZaman), y(ilkYuzde));
  for (const [zaman, yuzde] of noktalar.slice(1)) gercek.line_to(x(zaman), y(yuzde));

  const cizgiRengi = dolguRengi(ayar, seviye, t.accent, t[arac.id]);
  const grafik = div().relative().h(144).w_full()
    .accessibility_label(kalan
      ? m("Haftalık kalan kullanım grafiği. Son ölçüm: %{n} kaldı. Sınır %0.", { n: gorunenYuzde(hafta.yuzde, ayar.goster) })
      : m("Haftalık kullanım grafiği. Son ölçüm %{n}. Sınır %100.", { n: Math.round(hafta.yuzde) }))
    .child(ciz(PathBuilder.stroke(2).move_to("0%", y(0)).line_to("100%", y(0)), t.track))
    .child(ciz(sinir, t.muted)).child(ciz(gercek, cizgiRengi));
  if (son !== null) {
    grafik.child(ciz(PathBuilder.stroke(2).dash_array([6, 6])
      .move_to(x(olcum), y(hafta.yuzde)).line_to(x(hafta.yenilenme), y(son)), cizgiRengi));
  }
  const aciklama = son === null ? m("Noktalı çizgi sınırı gösterir.")
    : !ongoru.asiyor ? m("Bu hızla sınıra ulaşmaz. Noktalı çizgi sınırı gösterir.")
    : ongoru.bitisZamani <= simdi ? m("Bu hızla sınır dolmuş olabilir. Noktalı çizgi sınırı gösterir.")
    : m("Bu hızla {bitis} sonra sınıra ulaşır, yenilenmesine {yenilenme} var. Noktalı çizgi sınırı gösterir.", { bitis: sure(ongoru.bitisZamani - simdi), yenilenme: sure(hafta.yenilenme - simdi) });
  return govde.child(grafik).child(kotaNotu(aciklama).line_height("20px"));
}

function haftalikTahmin(simdi, sutun, ayar) {
  const veri = kotaVerisi();
  const grafikler = [];
  for (const arac of (veri.araclar ?? []).filter((a) => ayar.araclar.includes(a.id))) {
    const { kayit, eski } = kotaKaydi(arac, veri.hata);
    const hafta = kayit?.pencereler.find((p) => p.id === "hafta");
    if (!hafta || sinirDolu(hafta.yuzde)) continue;
    grafikler.push(haftalikGrafik(arac, hafta, veri.gecmis ?? [], olcumZamani(kayit, simdi), simdi, eski, ayar));
  }
  const el = v_flex().gap(12).child(baslik(m("Haftalık tahmin")));
  if (veri.gecmisHatasi) el.child(kotaNotu(veri.gecmisHatasi, true));
  if (!grafikler.length) {
    if (veri.hata) return el.child(kotaNotu(m("Tahmin gösterilemiyor. Kota okunamadı."), true));
    return el.child(kotaNotu(veri.araclar ? m("Tahmin için veri yok.") : m("Kota okunuyor…")));
  }
  return el.child((sutun ? h_flex().items_start() : v_flex()).gap(24).children(grafikler));
}

function aciklama(araclar, satir) {
  return h_flex().gap(16).flex_wrap().children(araclar.map((arac) =>
    h_flex().items_center().gap(8).child(aracKaresi(arac))
      .child(kotaNotu(satir ? `${ARAC_AD[arac]} ${satir[arac]}` : ARAC_AD[arac]))));
}

function bitenGorevler(gorevler, simdi, aralik) {
  const t = renk();
  const gunler = bitenGorevGunleri(gorevler, simdi);
  const enCok = Math.max(...gunler.map((g) => g.toplam));
  if (!enCok) return mesaj(m("Bu hafta biten görev yok"), m("Kartlar Bitti sütununa geçince sayılır."), { tur: "icKart" });
  const grafik = h_flex().gap(aralik).h(232).w_full().max_w(880).items_end();
  for (const gun of gunler) {
    const ad = m(GUN_ADLARI[new Date(gun.zaman).getDay()]);
    const sutun = v_flex().flex_1().min_w_0().gap(4)
      .accessibility_label(m("{gun}, {n} görev. {araclar}. Yazarı seçilmemiş {diger}.", { gun: ad, n: gun.toplam, araclar: ARACLAR.map((a) => `${ARAC_AD[a]} ${gun.sayilar[a]}`).join(", "), diger: gun.diger }))
      .child(kotaNotu(String(gun.toplam)).line_height("20px").text_center());
    if (gun.diger) sutun.child(div().rounded(4).w_full().h(160 * gun.diger / enCok).bg(t.muted));
    for (const arac of [...ARACLAR].reverse()) {
      if (gun.sayilar[arac]) sutun.child(div().rounded(4).w_full().h(160 * gun.sayilar[arac] / enCok).bg(t[arac]));
    }
    grafik.child(sutun.child(kotaNotu(ad).line_height("20px").text_center()));
  }
  return v_flex().gap(8).child(grafik).child(h_flex().flex_wrap().gap(16)
    .child(aciklama(ARACLAR))
    .when(gunler.some((g) => g.diger), (el) => el.child(h_flex().items_center().gap(8)
      .child(aracKaresi(null)).child(kotaNotu(m("Yazarı seçilmemiş"))))));
}

function projeDagilimi(projeler, gorevler, sutun) {
  const t = renk();
  const liste = (sutun ? h_flex().flex_wrap().items_start() : v_flex()).gap(24);
  const sayilar = new Map(projeler.map((p) => [p.yol, yazanSayaci()]));
  for (const { yol, gorev } of gorevler) {
    const arac = gorev.yazan?.arac;
    if (arac) sayilar.get(yol)[arac]++;
  }
  for (const p of projeler) {
    const satir = sayilar.get(p.yol);
    const araclar = ARACLAR.filter((arac) => satir[arac]);
    const toplam = araclar.reduce((n, arac) => n + satir[arac], 0);
    const kart = v_flex().gap(8).min_w_0().child(kotaAltBaslik(p.ad));
    if (toplam) {
      const cubuk = h_flex().gap(4).h(8);
      for (const arac of araclar) cubuk.child(div().flex_1().flex_grow(satir[arac]).h_full().bg(t[arac]).rounded(2));
      kart.child(cubuk).child(aciklama(araclar, satir));
    } else {
      kart.child(kotaNotu(m("Yazanı seçilmiş görev yok.")));
    }
    liste.child(kart.when(sutun, (el) => el.min_w(240).flex_1()));
  }
  return liste;
}

const gorunur = () => herdrPenceresi()?.visible !== false && etkinEkran() === "kullanim";
const projeleriAl = () => {
  const proje = seciliProje();
  return proje ? [proje] : projeler();
};

export default class Kullanim {
  init(cx) {
    kotaIzle(cx, "kullanim");
    this.erisim = new PanoErisim(() => listeDurumu() === "loading" ? null : projeleriAl().map((p) => p.yol), gorunur);
  }

  close() { this.erisim.kapat(); }

  panoBolumu(ad, icerik) {
    const { durum, gorevler, hatalar } = this.erisim.oku();
    const bolum = v_flex().gap(12).child(baslik(ad));
    if (durum === "yukleniyor") return bolum.child(iskelet());
    if (durum === "hata" || listeDurumu() === "unavailable") {
      return bolum.child(mesaj(m("Geçmiş okunamadı"), hatalar.map((h) => h.mesaj).join(" ") || m("Proje listesi alınamadı."), { hata: true, tur: "icKart" }));
    }
    if (hatalar.length) bolum.child(kotaNotu(hatalar.map((h) => h.mesaj).join(" "), true));
    return bolum.child(icerik(gorevler));
  }

  render(cx) {
    this.erisim.esitle(cx);
    const simdi = Date.now();
    const ayar = kullanimAyari();
    const cam = camAcik();
    return v_flex().id("kullanim").size_full().overflow_y_scrollbar().gap(cam ? OLCU.kenar : 24).p(sayfaDolgusu())
      .on_size_change(({ width }, cx) => {
        // Eşikler bölümlerin iç enine göredir: cam kartın dolgusu düşülür.
        const en = width / settings().zoom - (camAcik() ? 34 : 2 * sayfaDolgusu());
        const sutun = en >= 832;
        const grafikSutun = en >= 600;
        const gunAraligi = Math.min(24, Math.max(8, Math.round(en * 0.02 / 4) * 4));
        if (sutun === this.sutun && grafikSutun === this.grafikSutun && gunAraligi === this.gunAraligi) return;
        this.gunAraligi = gunAraligi;
        this.sutun = sutun;
        this.grafikSutun = grafikSutun;
        cx.notify();
      })
      // Kaydırılan sütunda kartlar ezilmesin: flex_none.
      .child(camBolum(v_flex().flex_none().gap(12).child(kotaBasligi("kullanim", m("Kullanılan sınırlar"), simdi))
        .child(kotaIcerigi(simdi, false, this.sutun))))
      .when(ayar.tahmin, (el) => el.child(camBolum(haftalikTahmin(simdi, this.grafikSutun, ayar).flex_none())))
      .child(camBolum(this.panoBolumu(m("Son 7 günde biten görevler"), (gorevler) => bitenGorevler(gorevler, simdi, this.gunAraligi ?? 24)).flex_none()))
      .child(camBolum(this.panoBolumu(m("Projelere göre yazan"), (gorevler) => gorevler.length
        ? projeDagilimi(projeleriAl(), gorevler, this.sutun)
        : mesaj(m("Henüz görev yok"), m("İlk görevle birlikte görünür."), { tur: "icKart" })).flex_none()));
  }
}
