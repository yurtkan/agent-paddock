import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// herdr ve proje.js yalnızca uygulamada var: ikisi de taklit edilir.
const h = globalThis.kokpitTaklit = {};
const modul = (adlar) => "data:text/javascript," + encodeURIComponent(
  adlar.map((ad) => `export const ${ad} = (...a) => globalThis.kokpitTaklit.${ad}(...a);`).join("\n"));
const taklitler = {
  herdr: modul(["agents", "hc", "panes", "readTextFile", "setShared", "shared", "spaces", "terminals",
    "watchFolder", "window", "checking", "exec", "appHome"]),
  "./proje.js": modul(["projeBul", "yerelSpaceler"]),
};
registerHooks({
  resolve: (ad, baglam, sonraki) => (Object.hasOwn(taklitler, ad)
    ? { url: taklitler[ad], shortCircuit: true } : sonraki(ad, baglam)),
});
const { soruYanitla, projeAjanTerminalleri } = await import("../paket/mods/kokpit/ortak/yanit.js");
const { bosPano, ekle, sor, yaz } = await import("../paket/mods/kokpit/cekirdek/pano.js");

let pano = ekle(bosPano(), { ad: "İş", yazan: { arac: "claude", model: "varsayılan" } }, 1);
pano = sor(pano, 1, "Hazır mı?", [], 2, "t1");
const gorev = pano.gorevler[0];
// Süre sınırı hiç dolmayan bağlam.
const cx = { sleep: () => new Promise(() => {}) };

const ajan = (address, parent) => ({ address, parent, state: "live", status: "idle", program: { key: "claude" } });
const spaces = [{ id: "s1", tabs: [{ id: "a" }] }, { id: "s2", tabs: [{ id: "b" }] }];
const gonderilen = [];
const depo = new Map();
Object.assign(h, {
  agents: () => [],
  spaces: () => spaces,
  yerelSpaceler: () => spaces,
  projeBul: () => ({ spaceler: ["s1"] }),
  panes: () => [{ terminal: "t1", tab: "a" }],
  terminals: () => [ajan("t1")],
  shared: (a) => depo.get(a),
  setShared: (a, d) => depo.set(a, d),
  readTextFile: async () => yaz(pano),
  hc: async (args) => { gonderilen.push(args); return { code: 0, stderr: "" }; },
});

test("aynı soruya aynı anda iki yanıt tek gönderim yapar; hatada kilit bırakılır", async () => {
  const erisim = { degistir: async () => ({}) };
  const sonuclar = await Promise.allSettled([1, 2].map(() => soruYanitla(cx, erisim, "/p", gorev, "Evet")));
  assert.deepEqual(sonuclar.map((s) => s.status), ["fulfilled", "rejected"]);
  assert.match(sonuclar[1].reason.message, /zaten gönderiliyor/);
  assert.equal(gonderilen.length, 1);

  const hc = h.hc;
  h.hc = async () => ({ code: 1, stderr: "olmadı" });
  await assert.rejects(soruYanitla(cx, erisim, "/p", gorev, "Evet"), /olmadı/);
  h.hc = hc;
  await soruYanitla(cx, erisim, "/p", gorev, "Evet");
  assert.equal(gonderilen.length, 2);
});

test("projeye aitlik zincirdeki ilk yerleşik terminalin space'ine göredir", () => {
  // t2 başka projede (s2) yerleşik ve s1'deki t1'den başlatılmış; t3 onun bölmesiz alt ajanı.
  h.panes = () => [{ terminal: "t1", tab: "a" }, { terminal: "t2", tab: "b" }];
  h.terminals = () => [ajan("t1"), ajan("t2", "t1"), ajan("t3", "t2"), ajan("t4", "t1")];
  assert.deepEqual(projeAjanTerminalleri("/p").map((a) => a.address), ["t1", "t4"]);
});

test("kilit 90 sn geçerlidir ve yalnızca sahibi bırakır", async (t) => {
  h.panes = () => [{ terminal: "t1", tab: "a" }];
  h.terminals = () => [ajan("t1")];
  const erisim = { degistir: async () => ({}) };
  const anahtar = JSON.stringify(["/p", gorev.no, gorev.soru.zaman]);
  const hc = h.hc;
  t.after(() => { h.hc = hc; depo.clear(); });
  let simdi = 1_000_000;
  t.mock.method(Date, "now", () => simdi);
  let bitir;
  h.hc = () => new Promise((r) => { bitir = r; });
  const ilk = soruYanitla(cx, erisim, "/p", gorev, "Evet");
  while (!bitir) await new Promise(setImmediate);
  simdi += 89_000;
  await assert.rejects(soruYanitla(cx, erisim, "/p", gorev, "Evet"), /zaten gönderiliyor/);
  // Süre dolunca yeni gönderim kilidi alır; eskisi onu bırakamaz.
  const yeni = { sahip: "baskasi", zaman: simdi };
  depo.set("kokpit.yanitKilidi", { [anahtar]: yeni });
  bitir({ code: 0, stderr: "" });
  await ilk;
  assert.deepEqual(depo.get("kokpit.yanitKilidi"), { [anahtar]: yeni });
  // Uygulama kapanmış gibi kalan kilit 90 sn sonra engellemez.
  simdi += 90_000;
  h.hc = hc;
  await soruYanitla(cx, erisim, "/p", gorev, "Evet");
});

test("zaman aşımından sonra ilk tıklama yalnızca uyarır, ikincisi gönderir", async (t) => {
  const hc = h.hc;
  t.after(() => { h.hc = hc; depo.clear(); });
  depo.clear();
  let gonderim = 0;
  h.hc = () => { gonderim++; return new Promise(() => {}); };
  const erisim = { degistir: async () => ({}) };
  const asim = { sleep: async () => {} };
  const yanitla = (baglam) => soruYanitla(baglam, erisim, "/p", gorev, "Evet");
  await assert.rejects(yanitla(asim), /terminali kontrol et/);
  await assert.rejects(yanitla(cx), /Yine de göndermek için yeniden tıkla/);
  assert.equal(gonderim, 1);
  // İkinci gönderim de aşarsa yine önce uyarılır.
  await assert.rejects(yanitla(asim), /terminali kontrol et/);
  await assert.rejects(yanitla(cx), /yeniden tıkla/);
  h.hc = async () => { gonderim++; return { code: 0, stderr: "" }; };
  await yanitla(cx);
  assert.equal(gonderim, 3);
  assert.deepEqual(depo.get("kokpit.yanitBelirsiz"), {});
});

test("beklenen ajan verilmişse, güncel hedef farklıyken gönderilmez", async (t) => {
  const hc = h.hc;
  t.after(() => { h.hc = hc; depo.clear(); });
  depo.clear();
  h.panes = () => [{ terminal: "t1", tab: "a" }];
  h.terminals = () => [ajan("t1")];
  let gonderim = 0;
  h.hc = async () => { gonderim++; return { code: 0, stderr: "" }; };
  const erisim = { degistir: async () => ({}) };
  await assert.rejects(soruYanitla(cx, erisim, "/p", gorev, "Evet", "t2"), /Görev başka ajana geçti/);
  assert.equal(gonderim, 0);
  assert.deepEqual(depo.get("kokpit.yanitKilidi"), {});
  await soruYanitla(cx, erisim, "/p", gorev, "Evet", "t1");
  assert.equal(gonderim, 1);
});
