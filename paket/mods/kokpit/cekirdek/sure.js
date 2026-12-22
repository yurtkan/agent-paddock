import { m } from "./dil.js";
import { tahmin } from "./kota.js";
import { esikEki, KULLANIM_VARSAYILAN } from "./kullanim-ayar.js";

const DAKIKA = 60_000;

export function sure(ms) {
  if (!Number.isFinite(ms)) return null;
  const dakika = Math.max(0, Math.round(ms / DAKIKA));
  const saat = Math.floor(dakika / 60);
  const gun = Math.floor(saat / 24);
  if (gun) return saat % 24 ? m("{g} g {sa} sa", { g: gun, sa: saat % 24 }) : m("{g} g", { g: gun });
  if (saat) return dakika % 60 ? m("{sa} sa {dk} dk", { sa: saat, dk: dakika % 60 }) : m("{sa} sa", { sa: saat });
  return m("{dk} dk", { dk: dakika });
}

export function sureOnce(zaman, simdi) {
  return Number.isFinite(zaman) ? m("{sure} önce", { sure: sure(simdi - zaman) }) : null;
}

export const olcumZamani = (veri, simdi) => Math.min(veri.veriZamani ?? veri.okundu, simdi);

export function olcumYasi(veriZamani, simdi, esikDk = 60) {
  return Number.isFinite(veriZamani) && (esikDk === null || simdi - veriZamani > esikDk * DAKIKA)
    ? m("{sure} ölçüldü", { sure: sureOnce(veriZamani, simdi) }) : null;
}

export function kullanimYenilenmeSozu(zaman, simdi) {
  if (!Number.isFinite(zaman) || zaman <= simdi) return yenilenmeSozu(zaman, simdi);
  const kalan = zaman - simdi;
  const dk = Math.round(kalan / DAKIKA);
  const saat = Math.floor(kalan / (60 * DAKIKA));
  const zamanSozu = saat >= 24 ? m("{g} g {sa} sa", { g: Math.floor(saat / 24), sa: saat % 24 })
    : dk >= 60 ? m("{sa} sa {dk} dk", { sa: Math.floor(dk / 60), dk: dk % 60 }) : m("{dk} dk", { dk });
  return m("{sure} sonra yenilenir", { sure: zamanSozu });
}

export const sinirDolu = (yuzde) => Math.round(yuzde) >= 100;
export const yenilenmeGecti = (zaman, simdi) => Number.isFinite(zaman) && zaman <= simdi;

export function yenilenmeSozu(zaman, simdi) {
  if (!Number.isFinite(zaman)) return m("Yenilenme zamanı bilinmiyor.");
  if (yenilenmeGecti(zaman, simdi)) return m("Yenilenme zamanı geçti.");
  return m("{sure} sonra yenilenir.", { sure: sure(zaman - simdi) });
}

export function tahminSozu(pencere, tahmin, simdi) {
  if (yenilenmeGecti(pencere.yenilenme, simdi)) return yenilenmeSozu(pencere.yenilenme, simdi);
  if (sinirDolu(pencere.yuzde)) {
    if (pencere.yenilenme > simdi) return m("Sınır doldu, {sure} sonra yenilenir.", { sure: sure(pencere.yenilenme - simdi) });
    return `${m("Sınır doldu.")} ${yenilenmeSozu(pencere.yenilenme, simdi)}`;
  }
  if (tahmin.tahminYuzde === null) return m("Tahmin için yeterli veri yok.");
  if (tahmin.asiyor) {
    if (tahmin.bitisZamani <= simdi) return m("Bu hızla sınır dolmuş olabilir. Yenile.");
    return m("Bu hızla {sure} sonra biter.", { sure: sure(tahmin.bitisZamani - simdi) });
  }
  return m("Bu hızla yetiyor.");
}

/** Uyarı seviyesinin tek kuralı: normal | dikkat | kritik. Eşikler kullanılan yüzdeye göredir;
 *  hız, ölçüm anındaki geçen süreye göre hesaplanır. */
export function kullanimSeviyesi(pencere, olcum, simdi, ayar = KULLANIM_VARSAYILAN) {
  if (yenilenmeGecti(pencere.yenilenme, simdi)) return "normal";
  if (sinirDolu(pencere.yuzde) || pencere.yuzde > ayar.kritik) return "kritik";
  return pencere.yuzde > ayar.dikkat || (ayar.hizUyarisi && tahmin(pencere, olcum).asiyor) ? "dikkat" : "normal";
}

/** Seviye ve altına yazılacak haber. */
export function kotaDurumu(pencere, olcum, simdi, ayar = KULLANIM_VARSAYILAN) {
  const gecti = yenilenmeGecti(pencere.yenilenme, simdi);
  const dolu = sinirDolu(pencere.yuzde);
  const seviye = kullanimSeviyesi(pencere, olcum, simdi, ayar);
  const ongoru = gecti || dolu || !ayar.hizUyarisi ? null : tahmin(pencere, olcum);
  const esik = pencere.yuzde > ayar.kritik ? ayar.kritik : ayar.dikkat;
  const haber = gecti ? yenilenmeSozu(pencere.yenilenme, simdi)
    : dolu || ongoru?.asiyor ? tahminSozu(pencere, ongoru, simdi)
    : seviye === "normal" ? null
    : ayar.goster === "kalan" ? (pencere.yuzde > ayar.kritik ? m("Kritik eşik aşıldı.") : m("Dikkat eşiği aşıldı."))
    : m("Kullanım %{esik}’{ek} geçti.", { esik, ek: esikEki(esik) });
  return { gecti, dolu, haber, seviye, uyari: seviye !== "normal" };
}
