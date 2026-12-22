import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bosMasa, durumSayilari, konum, KORIDOR_Y, odaBolgesi, ofisAjanlari, olcek, sonOkuyucu, taslakAnahtari,
  taslakTemizlenir, tasanlar, yerlestir, yuruyusYolu,
} from "../paket/mods/kokpit/cekirdek/ofis-plan.js";

const PROJELER = [{ yol: "/a", spaceler: ["s1"] }, { yol: "/b", spaceler: ["s2"] }];
const ajan = (address, status = "working", ek = {}) => ({ address, status, space: "s1", ...ek });
const kayit = (ek, yol = "/a") => ({ yol, gorev: { asama: "yapiliyor", soru: null, yazanAjan: null, denetleyenAjan: null, ...ek } });
const oda = (liste) => Object.fromEntries(liste.map((x) => [x.ajan.address, x.bolge]));

test("bölge: çalışan odada, boşta ve biten molada, blocked ve sorulu karşılamada, denetleyen denetimde", () => {
  const liste = ofisAjanlari(
    [ajan("t1"), ajan("t2", "idle"), ajan("t3", "done"), ajan("t4", "blocked"), ajan("t5"), ajan("t6", "idle"),
      ajan("t7", "working", { space: "s2" }), ajan("t8", "working", { space: "yok" })],
    [kayit({ soru: { ajan: "t5" } }), kayit({ asama: "denetim", denetleyenAjan: "t6" })],
    PROJELER,
  );
  assert.deepEqual(oda(liste), {
    t1: odaBolgesi("/a"), t2: "mola", t3: "mola", t4: "karsilama", t5: "karsilama", t6: "denetim", t7: odaBolgesi("/b"),
  });
  assert.deepEqual(durumSayilari(liste), { blocked: 2, working: 2, done: 1, idle: 2 });
});

test("başka projenin sorusu ajanı taşımaz; alt ajanı olan yöneticidir; sıra adrese göre", () => {
  const liste = ofisAjanlari(
    [ajan("t10", "working", { parent: "t2" }), ajan("t2")],
    [kayit({ soru: { ajan: "t2" } }, "/b")],
    PROJELER,
  );
  assert.deepEqual(liste.map((x) => [x.ajan.address, x.durum, x.yonetici]), [["t2", "working", true], ["t10", "working", false]]);
});

const x = (address, bolge = "mola") => ({ ajan: { address }, bolge });
const yerleri = (harita) => Object.fromEntries([...harita].map(([a, y]) => [a, y.yer]));

test("kimse gereksiz yere yer değiştirmez", () => {
  const ilk = yerlestir([x("t1"), x("t2"), x("t3")]);
  assert.deepEqual(yerleri(ilk), { t1: 0, t2: 1, t3: 2 });
  // t1 gider, t0 gelir: t2 ve t3 yerinde, yeni gelen boş yere.
  const sonra = yerlestir([x("t0"), x("t2"), x("t3")], ilk);
  assert.deepEqual(yerleri(sonra), { t2: 1, t3: 2, t0: 0 });
});

test("taşanlar boşalan yere önce oturur, görünenler kımıldamaz", () => {
  const ilk = yerlestir(["t1", "t2", "t3", "t4", "t5", "t6", "t7"].map((a) => x(a)));
  assert.deepEqual(tasanlar(ilk, "mola"), ["t5", "t6", "t7"]);
  const sonra = yerlestir(["t0", "t1", "t3", "t4", "t5", "t6", "t7"].map((a) => x(a)), ilk);
  assert.equal(sonra.get("t5").yer, 1);
  assert.equal(sonra.get("t4").yer, 3);
  assert.deepEqual(tasanlar(sonra, "mola"), ["t6", "t7", "t0"]);
  assert.equal(bosMasa(sonra, "mola"), null);
  assert.equal(bosMasa(sonra, "denetim"), 0);
});

test("bölgesi değişen yeni yer alır", () => {
  const ilk = yerlestir([x("t1"), x("t2")]);
  const sonra = yerlestir([x("t1", "denetim"), x("t2")], ilk);
  assert.deepEqual([sonra.get("t1"), sonra.get("t2")], [{ bolge: "denetim", yer: 0 }, { bolge: "mola", yer: 1 }]);
});

test("yürüyüş koridordan geçer, sıfır boylu adım atmaz", () => {
  const masa = konum({ bolge: odaBolgesi("/b"), yer: 0 }, ["/a", "/b"]);
  const mola = konum({ bolge: "mola", yer: 0 }, ["/a", "/b"]);
  assert.deepEqual(yuruyusYolu(masa, mola), [{ x: masa.x, y: KORIDOR_Y }, { x: mola.x, y: KORIDOR_Y }, mola]);
  assert.deepEqual(yuruyusYolu({ x: 10, y: KORIDOR_Y }, { x: 10, y: 184 }), [{ x: 10, y: 184 }]);
});

test("taslak proje, görev, soru zamanı ve ajana bağlıdır", () => {
  const soru = (yol, no, zaman) => ({ yol, gorev: { no, soru: { zaman } } });
  const ilk = taslakAnahtari(soru("/a", 1, 5), "t1");
  assert.equal(ilk, taslakAnahtari(soru("/a", 1, 5), "t1"));
  for (const baska of [taslakAnahtari(soru("/b", 1, 5), "t1"), taslakAnahtari(soru("/a", 2, 5), "t1"),
    taslakAnahtari(soru("/a", 1, 6), "t1"), taslakAnahtari(soru("/a", 1, 5), "t2")]) assert.notEqual(baska, ilk);
  assert.equal(taslakAnahtari(null, "t1"), null);
  const gonderilen = { anahtar: ilk, metin: "evet" };
  assert.equal(taslakTemizlenir({ anahtar: ilk, metin: "evet" }, gonderilen), true);
  assert.equal(taslakTemizlenir({ anahtar: ilk, metin: "evet ama" }, gonderilen), false);
  assert.equal(taslakTemizlenir({ anahtar: "baska", metin: "evet" }, gonderilen), false);
});

test("hızlı seçimde okumalar üst üste binmez, son seçilen okunur", async () => {
  const baslayan = [];
  const bitir = [];
  const uygulanan = [];
  const iste = sonOkuyucu((a) => new Promise((tamam) => { baslayan.push(a); bitir.push(() => tamam(a)); }));
  const uygula = (s) => uygulanan.push(s);
  const tik = () => new Promise((t) => setImmediate(t));
  iste("t1", uygula);
  iste("t2", uygula);
  iste("t3", uygula);
  assert.deepEqual(baslayan, ["t1"]);
  bitir[0]();
  await tik();
  assert.deepEqual(baslayan, ["t1", "t3"]);
  bitir[1]();
  await tik();
  assert.deepEqual(uygulanan, ["t3"]);
  // Seçim kaldırılınca süren okumanın sonucu uygulanmaz.
  iste("t4", uygula);
  iste(null, uygula);
  bitir[2]();
  await tik();
  assert.deepEqual([baslayan.length, uygulanan.length], [3, 1]);
});

test("sırada bekleyen okuma, ekran gizlendiyse ya da seçim değiştiyse başlamaz", async () => {
  const baslayan = [];
  const bitir = [];
  let gorunur = true;
  let secili = "t1";
  const iste = sonOkuyucu(
    (a) => new Promise((tamam) => { baslayan.push(a); bitir.push(() => tamam(a)); }),
    (a) => gorunur && secili === a,
  );
  const tik = () => new Promise((t) => setImmediate(t));
  iste("t1", () => {});
  secili = "t2";
  iste("t2", () => {});
  gorunur = false;
  bitir[0]();
  await tik();
  assert.deepEqual(baslayan, ["t1"]);
  // Okuyucu takılı kalmaz: ekran dönünce yeni istek okunur.
  gorunur = true;
  iste("t2", () => {});
  assert.deepEqual(baslayan, ["t1", "t2"]);
});

test("az projede odalar ortalanır; kat 4, 3 ya da 2", () => {
  assert.equal(konum({ bolge: odaBolgesi("/a"), yer: 0 }, ["/a"]).x, 128 + 36);
  assert.equal(olcek(384, 1600, 1000), 4);
  assert.equal(olcek(384, 1200, 700), 3);
  assert.equal(olcek(384, 1000, 700), 2);
  assert.equal(olcek(640, 1200, 700), 2);
});
