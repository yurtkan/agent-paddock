import { test } from "node:test";
import assert from "node:assert/strict";
import { gecenKotaYuzdesi, tahmin } from "../paket/mods/agent-paddock/cekirdek/kota.js";
import { kullanimYenilenmeSozu, olcumYasi, olcumZamani, kotaDurumu, sinirDolu, sure, sureOnce, tahminSozu, yenilenmeSozu } from "../paket/mods/agent-paddock/cekirdek/sure.js";
import { dilAyarla } from "../paket/mods/agent-paddock/cekirdek/dil.js";

dilAyarla("tr");

const dk = 60_000;
const simdi = Date.UTC(2026, 11, 22);

test("süre dakika, saat ve gün sınırlarında yuvarlanır", () => {
  assert.equal(sure(20 * dk), "20 dk");
  assert.equal(sure(59.9 * dk), "1 sa");
  assert.equal(sure(130 * dk), "2 sa 10 dk");
  assert.equal(sure(28 * 60 * dk), "1 g 4 sa");
  assert.equal(sure(96 * 60 * dk), "4 g");
  assert.equal(sure(-dk), "0 dk");
  assert.equal(sure(null), null);
});

test("yenilenme ve okuma bilinmeyen zamanları ayırır", () => {
  assert.equal(yenilenmeSozu(simdi + 130 * dk, simdi), "2 sa 10 dk sonra yenilenir.");
  assert.equal(yenilenmeSozu(simdi, simdi), "Yenilenme zamanı geçti.");
  assert.equal(yenilenmeSozu(null, simdi), "Yenilenme zamanı bilinmiyor.");
  assert.equal(kullanimYenilenmeSozu(simdi + 120 * dk, simdi), "2 sa 0 dk sonra yenilenir");
  assert.equal(kullanimYenilenmeSozu(simdi + 1440 * dk, simdi), "1 g 0 sa sonra yenilenir");
  assert.equal(kullanimYenilenmeSozu(simdi, simdi), "Yenilenme zamanı geçti.");
  assert.equal(sureOnce(simdi - 3 * dk, simdi), "3 dk önce");
  assert.equal(sureOnce(null, simdi), null);
});

test("kota tahmini aşımı, yeterli kotayı, dolu sınırı ve eksik veriyi söyler", () => {
  const hafta = { pencereDk: 10080, yenilenme: simdi + 4 * 24 * 60 * dk };
  const soz = (yuzde, pencere = hafta) => {
    const veri = { ...pencere, yuzde };
    return tahminSozu(veri, tahmin(veri, simdi), simdi);
  };
  assert.equal(soz(72), "Bu hızla 1 g 4 sa sonra biter.");
  assert.equal(soz(30), "Bu hızla yetiyor.");
  assert.equal(soz(100), "Sınır doldu, 4 g sonra yenilenir.");
  assert.equal(soz(99.5, { ...hafta, yenilenme: simdi + (4 * 24 + 20) * 60 * dk }),
    "Sınır doldu, 4 g 20 sa sonra yenilenir.");
  assert.equal(sinirDolu(99.49), false);
  assert.equal(soz(0, { ...hafta, yenilenme: null }), "Tahmin için yeterli veri yok.");
});

test("yenilenme anında ve sonrasında eski tahmin yerine yenilenme bilgisi gösterilir", () => {
  const pencere = { yuzde: 90, pencereDk: 300, yenilenme: simdi };
  const ongoru = tahmin(pencere, simdi - 120 * dk);
  assert.equal(ongoru.asiyor, true);
  assert.equal(tahminSozu(pencere, ongoru, simdi), "Yenilenme zamanı geçti.");
  assert.equal(tahminSozu(pencere, ongoru, simdi + dk), "Yenilenme zamanı geçti.");
  assert.equal(tahminSozu({ ...pencere, yuzde: 99.5 }, null, simdi), "Yenilenme zamanı geçti.");
});

test("tahmin ölçüm anına, çizgi ve kalan süre güncel saate göre hesaplanır", () => {
  const pencere = { yuzde: 50, pencereDk: 300, yenilenme: simdi + 60 * dk };
  const veri = { veriZamani: simdi - 180 * dk, okundu: simdi - 2 * dk };
  const olcum = olcumZamani(veri, simdi);
  const ongoru = tahmin(pencere, olcum);
  assert.equal(ongoru.gecenYuzde, 20);
  assert.equal(gecenKotaYuzdesi(pencere, simdi), 80);
  assert.equal(gecenKotaYuzdesi(pencere, simdi + 90 * dk), 100);
  assert.equal(tahminSozu(pencere, ongoru, simdi), "Bu hızla sınır dolmuş olabilir. Yenile.");
  assert.equal(yenilenmeSozu(pencere.yenilenme, simdi), "1 sa sonra yenilenir.");
  assert.equal(olcumZamani({ ...veri, veriZamani: null }, simdi), veri.okundu);
  assert.equal(olcumZamani({ ...veri, veriZamani: simdi + dk }, simdi), simdi);
});

test("ölçüm yaşının satır eşiği 60 dakikadır, ipucu bu eşiği kullanmaz", () => {
  assert.equal(olcumYasi(simdi - 61 * dk, simdi), "1 sa 1 dk önce ölçüldü");
  assert.equal(olcumYasi(simdi - 60 * dk, simdi), null);
  assert.equal(olcumYasi(simdi - 12 * dk, simdi, null), "12 dk önce ölçüldü");
  assert.equal(olcumYasi(null, simdi), null);
});

test("kota uyarısı hızı ölçüm anına göre verir, ekrana bakılan ana göre değil", () => {
  // 100 dakikalık pencerenin 40. dakikasında %50 ölçüldü; bakılırken 80. dakika.
  const pencere = { yuzde: 50, pencereDk: 100, yenilenme: simdi + 20 * dk };
  const durum = kotaDurumu(pencere, simdi - 40 * dk, simdi);
  assert.equal(durum.uyari, true);
  assert.match(durum.haber, /^Bu hızla .* biter\.$|dolmuş olabilir/);
  assert.equal(kotaDurumu(pencere, simdi, simdi).uyari, false);
});
