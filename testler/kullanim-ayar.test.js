import { test } from "node:test";
import assert from "node:assert/strict";
import { dolguRengi, esikDegistir, esikEki, gorunenYuzde, halkaNoktalari, KULLANIM_VARSAYILAN, kullanimAyarCoz }
  from "../paket/mods/agent-paddock/cekirdek/kullanim-ayar.js";
import { ARACLAR } from "../paket/mods/agent-paddock/cekirdek/ozet.js";
import { kotaDurumu, kullanimSeviyesi } from "../paket/mods/agent-paddock/cekirdek/sure.js";
import { dilAyarla } from "../paket/mods/agent-paddock/cekirdek/dil.js";

dilAyarla("tr");

const dk = 60_000;
const simdi = Date.UTC(2026, 11, 22);
// Yenilenmeye az kaldı: hız uyarısı yok.
const pencere = (yuzde) => ({ id: "5saat", yuzde, pencereDk: 300, yenilenme: simdi + 10 * dk });

test("eksik ve bozuk kullanım ayarı alan alan varsayılana döner", () => {
  assert.deepEqual(KULLANIM_VARSAYILAN.araclar, ARACLAR);
  assert.deepEqual(kullanimAyarCoz(undefined), { ...KULLANIM_VARSAYILAN, araclar: ["claude", "codex", "agy"] });
  const a = kullanimAyarCoz({ goster: "kalan", bicim: "pasta", renkler: { normal: "#ABCDEF", dikkat: "kirmizi" },
    gecenCizgi: true, tahmin: "evet", araclar: ["agy", "yok"] });
  assert.equal(a.goster, "kalan");
  assert.equal(a.bicim, "cubuk");
  assert.deepEqual(a.renkler, { normal: "#abcdef", dikkat: "#eec27a", kritik: "#ff8f7d" });
  assert.equal(a.gecenCizgi, true);
  assert.equal(a.tahmin, true);
  assert.deepEqual(a.araclar, ["agy"]);
  assert.deepEqual(kullanimAyarCoz({ araclar: [] }).araclar, []);
});

test("eşikler 5'in katıdır ve aralarında en az 5 kalır", () => {
  const esik = (k) => { const a = kullanimAyarCoz(k); return [a.dikkat, a.kritik]; };
  assert.deepEqual(esik({ dikkat: 60, kritik: 65 }), [60, 65]);
  assert.deepEqual(esik({ dikkat: 90, kritik: 90 }), [80, 95]);
  assert.deepEqual(esik({ dikkat: 62, kritik: 101 }), [80, 95]);
  assert.deepEqual(esikDegistir({ dikkat: 90, kritik: 95 }, "dikkat", 1), { dikkat: 90, kritik: 95 });
  assert.deepEqual(esikDegistir({ dikkat: 80, kritik: 85 }, "kritik", -1), { dikkat: 80, kritik: 85 });
  assert.deepEqual(esikDegistir({ dikkat: 80, kritik: 100 }, "kritik", 1), { dikkat: 80, kritik: 100 });
  assert.equal(esikEki(80), "i");
  assert.equal(esikEki(50), "yi");
});

test("kullanım seviyesi eşik, dolu sınır, hız ve yenilenmeye göre belirlenir", () => {
  const seviye = (p, ayar) => kullanimSeviyesi(p, simdi, simdi, ayar);
  assert.equal(seviye(pencere(80)), "normal");
  assert.equal(seviye(pencere(81)), "dikkat");
  assert.equal(seviye(pencere(96)), "kritik");
  assert.equal(seviye(pencere(99.6), { ...KULLANIM_VARSAYILAN, kritik: 100 }), "kritik");
  assert.equal(seviye({ ...pencere(96), yenilenme: simdi }), "normal");
  // Pencerenin yarısında %60: yenilenmeden biter.
  const hizli = { ...pencere(60), yenilenme: simdi + 150 * dk };
  assert.equal(seviye(hizli), "dikkat");
  const kapali = { ...KULLANIM_VARSAYILAN, hizUyarisi: false };
  assert.equal(seviye(hizli, kapali), "normal");
  assert.equal(kotaDurumu(hizli, simdi, simdi, kapali).haber, null);
});

test("kalan gösterimi sayıyı çevirir, seviyeyi kullanılana göre tutar", () => {
  assert.equal(gorunenYuzde(81.4, "kullanilan"), 81);
  assert.equal(gorunenYuzde(81.4, "kalan"), 19);
  assert.equal(gorunenYuzde(null, "kalan"), null);
  const ayar = { ...KULLANIM_VARSAYILAN, goster: "kalan" };
  const durum = kotaDurumu(pencere(81), simdi, simdi, ayar);
  assert.equal(durum.seviye, "dikkat");
  assert.equal(durum.haber, "Dikkat eşiği aşıldı.");
  assert.equal(kotaDurumu(pencere(81), simdi, simdi).haber, "Kullanım %80’i geçti.");
});

test("dolgu rengi renklendirme seçimine uyar", () => {
  const renk = (renklendirme, seviye) => dolguRengi({ ...KULLANIM_VARSAYILAN, renklendirme }, seviye, "#tema", "#arac");
  assert.equal(renk("durum", "normal"), "#tema");
  assert.equal(renk("durum", "dikkat"), "#eec27a");
  assert.equal(renk("durum", "kritik"), "#ff8f7d");
  assert.equal(renk("arac", "normal"), "#arac");
  assert.equal(renk("arac", "dikkat"), "#eec27a");
  assert.equal(renk("arac", "kritik"), "#ff8f7d");
  assert.equal(renk("tek", "kritik"), "#tema");
});

test("halka yayı tepeden başlar ve oran kadar döner", () => {
  assert.deepEqual(halkaNoktalari(0), []);
  const ceyrek = halkaNoktalari(25);
  assert.deepEqual(ceyrek[0].map(Math.round), [50, 10]);
  assert.deepEqual(ceyrek.at(-1).map(Math.round), [90, 50]);
});
