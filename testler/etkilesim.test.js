import { test } from "node:test";
import assert from "node:assert/strict";
import { bagHatasi, bosaltilir, formProjesi, kapananlar, gorevIstegi, istekIsi, Taslaklar } from "../paket/mods/agent-paddock/cekirdek/etkilesim.js";
import { dilAyarla } from "../paket/mods/agent-paddock/cekirdek/dil.js";

dilAyarla("tr");

test("yanıt taslağı soru kimliğiyle tutulur", () => {
  const taslaklar = new Taslaklar();
  const gorev = (no, zaman) => ({ no, soru: { zaman } });
  let n = 0;
  const kur = (g) => taslaklar.kur("/p", g, () => ({ n: ++n }));
  assert.ok(kur(gorev(1, 10)) && kur(gorev(2, 10)));
  assert.equal(kur(gorev(1, 10)), false);
  assert.notEqual(taslaklar.al("/p", gorev(1, 10)), taslaklar.al("/p", gorev(2, 10)));
  // Aynı görevin yeni sorusu eski taslağı almaz.
  assert.equal(taslaklar.al("/p", gorev(1, 11)), null);
  assert.equal(taslaklar.al("/p", { no: 1, soru: null }), null);
});

test("görev isteği tıklanan projeyi taşır; açık form yeniden kurulmaz", () => {
  const istek = gorevIstegi("yeni", "/p", "k1");
  assert.deepEqual(istek, { ad: "yeni", yol: "/p", kimlik: "k1" });
  assert.equal(istekIsi(istek, false), "yeni");
  assert.equal(istekIsi(istek, true), "odakla");
  assert.equal(istekIsi(gorevIstegi("geriAl", null, "k2"), true), "geriAl");
  assert.equal(istekIsi(null, false), null);
});

test("ajan bağlamadan önce proje ve kartın bağı yeniden doğrulanır", () => {
  const gorev = { no: 2, asama: "plan", yazanAjan: null, bagimli: [1] };
  const pano = { gorevler: [{ no: 1, asama: "plan", bagimli: [] }, gorev] };
  const durum = { cizilenYazan: null, ajanProjede: true, yazanCanli: false, surukle: false };
  assert.equal(bagHatasi(pano, 2, durum), null);
  assert.match(bagHatasi(pano, 9, durum), /artık yok/);
  assert.match(bagHatasi(pano, 2, { ...durum, ajanProjede: false }), /projesinde değil/);
  assert.match(bagHatasi(pano, 2, { ...durum, cizilenYazan: "t1" }), /bağı değişti/);
  assert.match(bagHatasi(pano, 2, { ...durum, surukle: true }), /Önce T-1/);
  assert.match(bagHatasi(pano, 2, { ...durum, surukle: true, yazanCanli: true }), /ajanı var/);
});

test("kapanan istek projesi başka projeye düşmez", () => {
  assert.equal(formProjesi("/b", ["/a", "/b"], "/a"), "/b");
  assert.equal(formProjesi("/yok", ["/a"], "/a"), null);
  assert.equal(formProjesi(null, ["/a", "/b"], "/b"), "/b");
  assert.equal(formProjesi(null, ["/a"], null), "/a");
});

test("kapanan sorunun taslağı bırakılır, okunamayan projeninki kalır", () => {
  const gorev = { no: 1, soru: { zaman: 5 } };
  const acik = JSON.stringify(["/a", 1, 5]);
  const kapanan = JSON.stringify(["/a", 2, 5]);
  const okunmayan = JSON.stringify(["/b", 1, 5]);
  const veri = { durum: "dolu", gorevler: [{ yol: "/a", gorev }], hatalar: [{ yol: "/b" }] };
  assert.deepEqual(kapananlar([acik, kapanan, okunmayan], veri, ["/a", "/b"]), [kapanan]);
  assert.deepEqual(kapananlar([kapanan], veri, []), []);
  assert.deepEqual(kapananlar([kapanan], { ...veri, durum: "yukleniyor" }, ["/a"]), []);
});

test("alan yalnızca gönderilen metni taşıyorsa boşaltılır", () => {
  assert.equal(bosaltilir(" Evet ", " Evet "), true);
  assert.equal(bosaltilir("Evet ", "Evet"), false);
  assert.equal(bosaltilir("Evet ama", "Evet"), false);
  assert.equal(bosaltilir(undefined, "Evet"), false);
});
