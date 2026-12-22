import { tahmin } from "./kota.js";
import { esikEki, KULLANIM_VARSAYILAN } from "./kullanim-ayar.js";

const DAKIKA = 60_000;

export function sure(ms) {
  if (!Number.isFinite(ms)) return null;
  const dakika = Math.max(0, Math.round(ms / DAKIKA));
  const saat = Math.floor(dakika / 60);
  const gun = Math.floor(saat / 24);
  if (gun) return saat % 24 ? `${gun} g ${saat % 24} sa` : `${gun} g`;
  if (saat) return dakika % 60 ? `${saat} sa ${dakika % 60} dk` : `${saat} sa`;
  return `${dakika} dk`;
}

export function sureOnce(zaman, simdi) {
  return Number.isFinite(zaman) ? `${sure(simdi - zaman)} önce` : null;
}

export const olcumZamani = (veri, simdi) => Math.min(veri.veriZamani ?? veri.okundu, simdi);

export function olcumYasi(veriZamani, simdi, esikDk = 60) {
  return Number.isFinite(veriZamani) && (esikDk === null || simdi - veriZamani > esikDk * DAKIKA)
    ? `${sureOnce(veriZamani, simdi)} ölçüldü` : null;
}

export function kullanimYenilenmeSozu(zaman, simdi) {
  if (!Number.isFinite(zaman) || zaman <= simdi) return yenilenmeSozu(zaman, simdi);
  const kalan = zaman - simdi;
  const dk = Math.round(kalan / DAKIKA);
  const saat = Math.floor(kalan / (60 * DAKIKA));
  const zamanSozu = saat >= 24 ? `${Math.floor(saat / 24)} g ${saat % 24} sa`
    : dk >= 60 ? `${Math.floor(dk / 60)} sa ${dk % 60} dk` : `${dk} dk`;
  return `${zamanSozu} sonra yenilenir`;
}

export const sinirDolu = (yuzde) => Math.round(yuzde) >= 100;
export const yenilenmeGecti = (zaman, simdi) => Number.isFinite(zaman) && zaman <= simdi;

export function yenilenmeSozu(zaman, simdi) {
  if (!Number.isFinite(zaman)) return "Yenilenme zamanı bilinmiyor.";
  if (yenilenmeGecti(zaman, simdi)) return "Yenilenme zamanı geçti.";
  return `${sure(zaman - simdi)} sonra yenilenir.`;
}

export function tahminSozu(pencere, tahmin, simdi) {
  if (yenilenmeGecti(pencere.yenilenme, simdi)) return yenilenmeSozu(pencere.yenilenme, simdi);
  if (sinirDolu(pencere.yuzde)) {
    if (pencere.yenilenme > simdi) return `Sınır doldu, ${sure(pencere.yenilenme - simdi)} sonra yenilenir.`;
    return `Sınır doldu. ${yenilenmeSozu(pencere.yenilenme, simdi)}`;
  }
  if (tahmin.tahminYuzde === null) return "Tahmin için yeterli veri yok.";
  if (tahmin.asiyor) {
    if (tahmin.bitisZamani <= simdi) return "Bu hızla sınır dolmuş olabilir. Yenile.";
    return `Bu hızla ${sure(tahmin.bitisZamani - simdi)} sonra biter.`;
  }
  return "Bu hızla yetiyor.";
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
    : ayar.goster === "kalan" ? (pencere.yuzde > ayar.kritik ? "Kritik eşik aşıldı." : "Dikkat eşiği aşıldı.")
    : `Kullanım %${esik}’${esikEki(esik)} geçti.`;
  return { gecti, dolu, haber, seviye, uyari: seviye !== "normal" };
}
