import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { karsitlik, palet, secimCoz, secimGecerli, temaEzilmis, TEMALAR, temaDuzeni, temaImzasi, temaRenkleri, VARSAYILAN_SECIM, VURGULAR, ZEMINLER } from "../paket/mods/kokpit/cekirdek/temalar.js";
import { secimBellegi, temaYazari } from "../paket/mods/kokpit/cekirdek/tema-yazim.js";

const paket = JSON.parse(readFileSync(new URL("../paket/layouts/kokpit.json", import.meta.url), "utf8"));
const bul = (d, id) => (d.id === id ? d : (d.children ?? []).map((c) => bul(c, id)).find(Boolean));

test("varsayılan tema paketteki düzeni birebir verir ve her temadan geri dönülür", () => {
  assert.deepEqual(temaDuzeni(paket, VARSAYILAN_SECIM), paket);
  for (const { id } of TEMALAR) {
    for (const [zemin] of ZEMINLER) {
      const degisen = temaDuzeni(paket, { tema: id, vurgu: "#f28b82", zemin });
      assert.deepEqual(temaDuzeni(degisen, VARSAYILAN_SECIM), paket);
    }
  }
});

test("her temada yazı ve soluk yazı, yüzeylerde en az 4.5:1 karşıtlıktadır", () => {
  assert.equal(TEMALAR.length, 5);
  for (const t of TEMALAR) {
    for (const zemin of [t.zemin, t.sayfa, t.terminal, t.yan, t.kart, t.yuksek, t.secili]) {
      for (const yazi of [t.yazi, t.soluk]) assert.ok(karsitlik(yazi, zemin) >= 4.5, `${t.ad}: ${yazi} / ${zemin}`);
    }
    assert.equal(temaRenkleri({ tema: t.id }).blocked, "#ffb08a");
    for (const vurgu of [null, ...VURGULAR.map(([kod]) => kod), "#000000", "#ffffff", "#777777"]) {
      const p = palet({ tema: t.id, vurgu });
      for (const zemin of [p.vurgu, p.vurguUstu]) assert.ok(karsitlik(p.vurguYazi, zemin) >= 4.5, `${t.ad}: ${p.vurgu} / ${zemin}`);
      for (const zemin of [p.zemin, p.sayfa, p.kart, p.yuksek, p.secili]) assert.ok(karsitlik(p.odak, zemin) >= 3, `${t.ad}: odak ${p.vurgu}`);
    }
  }
});

test("zemin seçimi arka planı ve bulanıklığı ayarlar; sabit renkli düğümler temayı izler", () => {
  const cam = temaDuzeni(paket, { tema: "gece", zemin: "cam" });
  assert.equal(cam.window_blur, true);
  assert.equal(cam.background, `${palet({ tema: "gece" }).sayfa}d9`);
  assert.equal(bul(cam, "ekranlar").background, palet({ tema: "gece" }).sayfa);
  assert.equal(bul(cam, "main").content.pane.background, bul(cam, "terminal-soru").background);
  const duz = temaDuzeni(cam, { tema: "gece", zemin: "duz" });
  assert.equal("window_blur" in duz, false);
  assert.ok(duz.background.gradient);
  assert.notEqual(temaImzasi(cam), temaImzasi(duz));
  assert.equal(temaImzasi(duz), temaImzasi(temaDuzeni(duz, { tema: "gece", zemin: "duz" })));
});

test("geçersiz seçim alanları varsayılana döner", () => {
  assert.deepEqual(secimCoz({ tema: "yok", vurgu: "kirmizi", zemin: 4 }), VARSAYILAN_SECIM);
  assert.deepEqual(secimCoz(null), VARSAYILAN_SECIM);
  assert.equal(secimCoz({ vurgu: "#ABCDEF" }).vurgu, "#abcdef");
});

test("tema dönüşümü Kokpit'in yönetmediği renkleri korur", () => {
  const duzen = { ...paket, colors: { ...paket.colors, ansi1: "#ff0000" } };
  assert.equal(temaDuzeni(temaDuzeni(duzen, { tema: "orman" }), VARSAYILAN_SECIM).colors.ansi1, "#ff0000");
});

test("geçersiz kayıt açılışta uygulanmaz; Herdr teması yüzeylerden de anlaşılır", () => {
  assert.equal(secimGecerli({ tema: "eski-tema" }), false);
  assert.equal(secimGecerli({ tema: "gece", vurgu: null, zemin: "cam" }), true);
  const renkler = temaRenkleri(VARSAYILAN_SECIM);
  assert.equal(temaEzilmis(renkler, VARSAYILAN_SECIM), false);
  assert.equal(temaEzilmis({ ...renkler, popover: "#222222" }, VARSAYILAN_SECIM), true);
});

// Okuyup yazması geciken sahte düzen dosyası.
function sahte(metin = JSON.stringify(paket)) {
  const d = { metin, yazimlar: 0, secim: VARSAYILAN_SECIM, acik: paket, paket: "p1", kayit: null };
  const bekle = () => new Promise((r) => setImmediate(r));
  d.uygula = temaYazari({
    oku: async () => { await bekle(); return d.metin; },
    yaz: async (yeni, beklenen) => {
      await bekle();
      if (beklenen !== d.metin) throw new Error("değişmiş");
      d.metin = yeni;
      d.yazimlar++;
    },
    secim: () => d.secim,
    acik: () => d.acik,
    paket: async () => d.paket,
    sonKayit: () => d.kayit,
    kayitYaz: (kayit) => { d.kayit = kayit; },
  });
  return d;
}

test("hızlı Kokpit → Gece → Kokpit: son seçim kazanır", async () => {
  const d = sahte();
  d.secim = { tema: "gece" };
  const ilk = d.uygula();
  d.secim = VARSAYILAN_SECIM;
  assert.equal(d.uygula(), ilk);
  await ilk;
  assert.deepEqual(JSON.parse(d.metin), paket);
});

test("yazım bakılan ekranı korur; arada değişen dosya yeniden okunur", async () => {
  const d = sahte();
  d.secim = { tema: "gece" };
  d.acik = JSON.parse(d.metin);
  bul(d.acik, "ekranlar").active = "ofis";
  const is = d.uygula();
  d.metin = JSON.stringify({ ...paket, ek: 1 });
  await is;
  const yazilan = JSON.parse(d.metin);
  assert.equal(bul(yazilan, "ekranlar").active, "ofis");
  assert.equal(yazilan.ek, 1);
  assert.equal(d.yazimlar, 1);
  await d.uygula();
  assert.equal(d.yazimlar, 1);
});

test("bozuk ya da olmayan dosyaya yazılmaz", async () => {
  for (const metin of ["{", "null", null]) {
    const d = sahte();
    d.metin = metin;
    await assert.rejects(d.uygula());
    assert.equal(d.yazimlar, 0);
  }
});

test("art arda seçimlerde önceki alan kaybolmaz", () => {
  let kayit = VARSAYILAN_SECIM;
  let yazilan = null;
  const bellek = secimBellegi(() => kayit, (s) => { yazilan = s; }); // okunan değer geride kalır
  bellek.sec({ zemin: "duz" });
  bellek.sec({ tema: "orman" });
  assert.deepEqual(yazilan, { tema: "orman", vurgu: null, zemin: "duz" });
  kayit = yazilan;
  assert.deepEqual(bellek.al(), kayit);
  kayit = { ...kayit, tema: "komur" };
  assert.equal(bellek.al().tema, "komur");
});

test("açılış: paket düzenine ve son uygulanana tema yazılır, elle düzenlenmişe dokunulmaz", async () => {
  const d = sahte();
  d.secim = { tema: "gece" };
  await d.uygula({ acilis: true }); // kurulumun yeni yazdığı paket düzeni
  assert.equal(d.yazimlar, 1);
  d.secim = { tema: "orman" };
  await d.uygula({ acilis: true }); // dosya son uygulanan hâlde
  assert.equal(d.yazimlar, 2);

  const elle = JSON.parse(d.metin);
  elle.colors.foreground = "#123456";
  d.metin = JSON.stringify(elle);
  await d.uygula({ acilis: true });
  assert.equal(d.yazimlar, 2);
  await d.uygula(); // kullanıcı tema seçti
  assert.equal(d.yazimlar, 3);
});

test("açılış: elle varsayılana dönüş kurulum yenilemesi sayılmaz", async () => {
  const d = sahte();
  d.secim = { tema: "gece" };
  await d.uygula({ acilis: true });
  d.metin = JSON.stringify(paket); // kullanıcı ya da aynı paket varsayılana döndürdü
  await d.uygula({ acilis: true });
  assert.equal(d.yazimlar, 1);
  d.paket = "p2"; // kurulum yeni paket yazdı
  await d.uygula({ acilis: true });
  assert.equal(d.yazimlar, 2);

  const ozetsiz = sahte();
  ozetsiz.paket = null;
  ozetsiz.secim = { tema: "gece" };
  await ozetsiz.uygula({ acilis: true });
  assert.equal(ozetsiz.yazimlar, 0);
});
