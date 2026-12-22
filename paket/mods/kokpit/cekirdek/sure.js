import { tahmin } from "./kota.js";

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

/** Kota uyarısının tek kaynağı: hız, ölçüm anındaki geçen süreye göre hesaplanır. */
export function kotaDurumu(pencere, olcum, simdi) {
  const gecti = yenilenmeGecti(pencere.yenilenme, simdi);
  const dolu = sinirDolu(pencere.yuzde);
  const ongoru = gecti || dolu ? null : tahmin(pencere, olcum);
  const haber = gecti ? yenilenmeSozu(pencere.yenilenme, simdi)
    : dolu || ongoru?.asiyor ? tahminSozu(pencere, ongoru, simdi)
    : pencere.yuzde > 80 ? "Kullanım %80’i geçti." : null;
  return { gecti, dolu, haber, uyari: Boolean(haber) && !gecti };
}
