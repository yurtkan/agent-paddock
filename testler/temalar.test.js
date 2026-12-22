import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { arkaUyarisi, camZemini, eskiImza, etiketZemini, gorselUzantisi, kartZemini, MANZARA_EN_ACIK, karsitlik, kokAlfa, palet, secimCoz, secimGecerli, temaEzilmis, TEMALAR, temaDuzeni, temaImzasi, temaRenkleri, VARSAYILAN_SECIM, VURGULAR, ZEMINLER } from "../paket/mods/agent-paddock/cekirdek/temalar.js";
import { secimBellegi, temaYazari } from "../paket/mods/agent-paddock/cekirdek/tema-yazim.js";

const paket = JSON.parse(readFileSync(new URL("../paket/layouts/agent-paddock.json", import.meta.url), "utf8"));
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
  assert.equal(cam.background.slice(0, 7), palet({ tema: "gece" }).sayfa);
  assert.equal(cam.background.slice(7), Math.round(kokAlfa({ tema: "gece" }) * 255).toString(16));
  assert.equal("background" in bul(cam, "ekranlar"), false);
  assert.equal(bul(cam, "terminal").background, palet({ tema: "gece" }).sayfa);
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

test("tema dönüşümü Agent Paddock'un yönetmediği renkleri korur", () => {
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

test("hızlı Agent Paddock → Gece → Agent Paddock: son seçim kazanır", async () => {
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
  assert.deepEqual(yazilan, { tema: "orman", vurgu: null, zemin: "duz", cam: true, saydamlik: 70, arkaSaydamlik: 60, gorsel: null });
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

test("cam alanları: eski kayıt varsayılanla okunur, saydamlık 0-90 arasında tutulur", () => {
  const eski = { tema: "gece", vurgu: null, zemin: "cam" };
  assert.deepEqual(secimCoz(eski), { ...eski, cam: true, saydamlik: 70, arkaSaydamlik: 60, gorsel: null });
  assert.equal(secimGecerli(eski), true);
  assert.equal(secimCoz({ cam: false }).cam, false);
  for (const [girilen, beklenen] of [[-5, 0], [200, 90], [33.4, 33], ["40", 70], [NaN, 70]]) {
    assert.equal(secimCoz({ saydamlik: girilen }).saydamlik, beklenen);
  }
  assert.equal(camZemini(eski, 0), `${palet(eski).yan}ff`);
  const enSaydam = parseInt(camZemini({ ...eski, saydamlik: 90 }).slice(7), 16);
  // Masaüstünde kullanıcının saydamlığı kısıtlanmaz; uyarı ayrıdır.
  assert.equal(enSaydam, 0x19);
});

test("Masaüstü zemini cam kapalıyken de bulanıktır; renk katmanı kaydırıcıdan gelir", () => {
  const sayfa = palet({ tema: "gece" }).sayfa;
  for (const cam of [true, false]) {
    for (const [arkaSaydamlik, alfa] of [[0, "ff"], [60, "66"], [100, "00"]]) {
      const d = temaDuzeni(paket, { tema: "gece", zemin: "cam", cam, arkaSaydamlik });
      assert.equal(d.window_blur, true);
      assert.equal(d.background, `${sayfa}${alfa}`);
    }
  }
  assert.deepEqual(temaDuzeni(paket, { ...VARSAYILAN_SECIM, cam: false, saydamlik: 0 }).background, paket.background);
});

test("Görsel zemini yalnız uygulama klasörüne göre doğrulanmış yolu kabul eder; yoksa Manzara", () => {
  const gorsel = "backgrounds/agent-paddock-0a1b2c.webp";
  const d = temaDuzeni(paket, { zemin: "gorsel", gorsel });
  assert.deepEqual(d.background, { image: gorsel, fit: "cover" });
  assert.equal("window_blur" in d, false);
  assert.deepEqual(temaDuzeni(d, VARSAYILAN_SECIM), paket);
  for (const kotu of [null, "/tmp/a.png", "backgrounds/../agent-paddock-1.png", "backgrounds/agent-paddock-../1.png",
    "~/agent-paddock-1.png", "backgrounds/agent-paddock-1.svg", "backgrounds/agent-paddock-1.png/..", 5]) {
    assert.equal(secimCoz({ gorsel: kotu }).gorsel, null, String(kotu));
    assert.deepEqual(temaDuzeni(paket, { zemin: "gorsel", gorsel: kotu }).background, paket.background);
  }
  assert.equal(gorselUzantisi("/a b/Foto.JPEG"), "jpeg");
  assert.equal(gorselUzantisi("/a/foto.gif"), null);
});

test("açık arka planda okunmayabilecek ayar uyarılır, kısıtlanmaz", () => {
  assert.equal(arkaUyarisi({ zemin: "manzara", saydamlik: 90 }), false);
  assert.equal(arkaUyarisi({ zemin: "cam", arkaSaydamlik: 0 }), false);
  assert.equal(arkaUyarisi({ zemin: "cam", arkaSaydamlik: 100 }), true);
  const gorsel = "backgrounds/agent-paddock-1.png";
  assert.equal(arkaUyarisi({ zemin: "gorsel", gorsel }), true);
  assert.equal(arkaUyarisi({ zemin: "gorsel", gorsel, saydamlik: 0 }), false);
  assert.equal(arkaUyarisi({ zemin: "gorsel" }), false);
});

test("eski Masaüstü kaydı açılışta yeni saydamlıkla yazılır, elle düzenlenmişe dokunulmaz", async () => {
  for (const [elle, yazim] of [[false, 1], [true, 0]]) {
    const d = sahte();
    const eski = temaDuzeni(paket, { zemin: "cam" });
    eski.background = `${palet({}).sayfa}d9`;
    d.kayit = { imza: temaImzasi(eski), paket: "p1" };
    if (elle) eski.background = "#000000d9";
    d.metin = JSON.stringify(eski);
    d.secim = { tema: "paddock", vurgu: null, zemin: "cam" };
    await d.uygula({ acilis: true });
    assert.equal(d.yazimlar, yazim);
  }
});

test("cam kapalı düzen bugünkü çerçeveyi verir, açınca pakete döner", () => {
  const kapali = temaDuzeni(paket, { ...VARSAYILAN_SECIM, cam: false });
  const yigin = bul(kapali, "ekranlar");
  assert.deepEqual([yigin.background, yigin.radius, yigin.border], ["#0e191b", 12, { width: 1, color: "border" }]);
  assert.equal("radius" in bul(kapali, "terminal"), false);
  assert.equal("background" in bul(kapali, "terminal"), false);
  assert.equal("radius" in bul(kapali, "ofis"), false);
  assert.notEqual(temaImzasi(kapali), temaImzasi(paket));
  assert.deepEqual(temaDuzeni(kapali, VARSAYILAN_SECIM), paket);
});

test("cam öncesi sürümün son uygulanan düzeni açılışta yenilenir; elle değişen çerçeve korunur", async () => {
  const eskiDuzen = temaDuzeni(paket, { tema: "gece", cam: false });
  for (const [elle, yazim] of [[false, 1], [true, 0]]) {
    const d = sahte();
    const duzen = structuredClone(eskiDuzen);
    d.kayit = { imza: eskiImza(duzen), paket: "p1" };
    if (elle) bul(duzen, "ekranlar").radius = 4;
    d.metin = JSON.stringify(duzen);
    d.secim = { tema: "gece" };
    await d.uygula({ acilis: true });
    assert.equal(d.yazimlar, yazim);
  }
});

test("cam kartta soluk yazı en açık arka planda ve en yüksek saydamlıkta 4.5:1 kalır", () => {
  const karisim = (ust, alt, alfa) => "#" + [1, 3, 5].map((i) =>
    Math.round(parseInt(ust.slice(i, i + 2), 16) * alfa + parseInt(alt.slice(i, i + 2), 16) * (1 - alfa))
      .toString(16).padStart(2, "0")).join("");
  const olc = (yazi, renk, arka) => karsitlik(yazi, karisim(renk.slice(0, 7), arka, parseInt(renk.slice(7), 16) / 255));
  for (const { id } of TEMALAR) {
    for (const [zemin, arka] of [["manzara", MANZARA_EN_ACIK], ["cam", "#ffffff"], ["gorsel", "#ffffff"]]) {
      const secim = { tema: id, zemin, saydamlik: 90 };
      for (const alan of ["kart", "secili", "blok"]) {
        const renk = kartZemini(secim, alan);
        assert.ok(parseInt(renk.slice(7), 16) / 255 >= 0.82 - 1 / 255, `${id} ${alan}: ${renk}`);
        assert.ok(olc(palet(secim).soluk, renk, arka) >= 4.45, `${id} ${zemin} ${alan}`);
      }
    }
    // Manzarada menü paneli ve kapsüller kart olmadan da okunur.
    const secim = { tema: id, saydamlik: 90 };
    assert.ok(olc(palet(secim).yazi, camZemini(secim), MANZARA_EN_ACIK) >= 4.5, `${id} yazı`);
    assert.ok(olc(palet(secim).soluk, camZemini(secim), MANZARA_EN_ACIK) >= 4.45, `${id} soluk`);
  }
});

test("kart dışı yazının hapı yalnız Masaüstü ve Görsel'de; beyaz arka planda 4.5:1", () => {
  const karisim = (ust, alfa) => "#" + [1, 3, 5].map((i) =>
    Math.round(parseInt(ust.slice(i, i + 2), 16) * alfa + 255 * (1 - alfa)).toString(16).padStart(2, "0")).join("");
  for (const zemin of ["manzara", "duz"]) assert.equal(etiketZemini({ zemin }), null);
  for (const zemin of ["cam", "gorsel"]) assert.equal(etiketZemini({ zemin, cam: false }), null);
  for (const { id } of TEMALAR) {
    for (const zemin of ["cam", "gorsel"]) {
      for (const saydamlik of [0, 70, 90]) {
        const secim = { tema: id, zemin, saydamlik };
        const hap = etiketZemini(secim);
        const son = karisim(hap.slice(0, 7), parseInt(hap.slice(7), 16) / 255);
        for (const yazi of [palet(secim).yazi, palet(secim).soluk]) {
          assert.ok(karsitlik(yazi, son) >= 4.5, `${id} ${zemin} ${saydamlik}: ${yazi} / ${son}`);
        }
      }
    }
  }
});
