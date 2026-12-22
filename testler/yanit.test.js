import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { dilAyarla } from "../paket/mods/agent-paddock/cekirdek/dil.js";

dilAyarla("tr");

// herdr ve proje.js yalnızca uygulamada var: ikisi de taklit edilir.
const h = globalThis.paddockTaklit = {};
const modul = (adlar) => "data:text/javascript," + encodeURIComponent(
  adlar.map((ad) => `export const ${ad} = (...a) => globalThis.paddockTaklit.${ad}(...a);`).join("\n"));
const taklitler = {
  herdr: modul(["agents", "hc", "panes", "readTextFile", "setShared", "shared", "spaces", "terminals",
    "watchFolder", "window", "checking", "exec", "appHome", "openOverlay", "closeOverlay", "run", "focused", "settings"]),
  "./proje.js": modul(["projeBul", "yerelSpaceler", "ekranaGit", "projeSec", "etkinEkran", "listeDurumu", "projeler", "seciliProje"]),
  "../ekranlar/bildirim.js": "data:text/javascript," + encodeURIComponent(
    ["GONDERIM", "KAPALI", "OLCU", "TASLAK"].map((ad) => `export const BILDIRIM_${ad} = "${ad}";`).join("\n")),
};
registerHooks({
  resolve: (ad, baglam, sonraki) => (Object.hasOwn(taklitler, ad)
    ? { url: taklitler[ad], shortCircuit: true } : sonraki(ad, baglam)),
});
const { ajanBul, bagliAjanDurumu, soruYanitla, projeAjanTerminalleri } = await import("../paket/mods/agent-paddock/ortak/yanit.js");
const { devamRolleri } = await import("../paket/mods/agent-paddock/cekirdek/devam.js");
const { bosPano, ekle, sor, yaz } = await import("../paket/mods/agent-paddock/cekirdek/pano.js");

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
  depo.set("agent-paddock.yanitKilidi", { [anahtar]: yeni });
  bitir({ code: 0, stderr: "" });
  await ilk;
  assert.deepEqual(depo.get("agent-paddock.yanitKilidi"), { [anahtar]: yeni });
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
  assert.deepEqual(depo.get("agent-paddock.yanitBelirsiz"), {});
});

test("izin penceresinde bekleyen ajana gönderilmez, soru açık kalır", async (t) => {
  const { hc, panes, terminals } = h;
  t.after(() => { Object.assign(h, { hc, panes, terminals }); depo.clear(); });
  depo.clear();
  h.panes = () => [{ terminal: "t1", tab: "a" }];
  h.terminals = () => [{ ...ajan("t1"), status: "blocked" }];
  let gonderim = 0;
  let yazim = 0;
  h.hc = async () => { gonderim++; return { code: 0, stderr: "" }; };
  const erisim = { degistir: async () => { yazim++; return {}; } };
  await assert.rejects(soruYanitla(cx, erisim, "/p", gorev, "Evet"), /izin penceresinde/);
  assert.deepEqual([gonderim, yazim], [0, 0]);
  assert.deepEqual(depo.get("agent-paddock.yanitKilidi"), {});
});

test("hc çıkış kodu 9 izin durumudur", async (t) => {
  const { hc } = h;
  t.after(() => { h.hc = hc; depo.clear(); });
  depo.clear();
  h.hc = async () => ({ code: 9, stderr: "blocked" });
  let yazim = 0;
  await assert.rejects(soruYanitla(cx, { degistir: async () => { yazim++; } }, "/p", gorev, "Evet"), /izin penceresinde/);
  assert.equal(yazim, 0);
});

test("proje ajanının kaydında açılacak terminal vardır", async (t) => {
  const { panes, terminals } = h;
  t.after(() => { Object.assign(h, { panes, terminals }); });
  const { projeAjani } = await import("../paket/mods/agent-paddock/ortak/yanit.js");
  h.panes = () => [{ terminal: "t1", tab: "a" }];
  h.terminals = () => [ajan("t1"), ajan("t3", "t1")];
  assert.equal(projeAjani("/p", "t3").ac, "t1");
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
  assert.deepEqual(depo.get("agent-paddock.yanitKilidi"), {});
  await soruYanitla(cx, erisim, "/p", gorev, "Evet", "t1");
  assert.equal(gonderim, 1);
});

test("kart çizildikten sonra soru aynı kalsa da değişen veya yeni bağlanan ajana gönderilmez", async (t) => {
  const { hc, panes, terminals, readTextFile } = h;
  t.after(() => { Object.assign(h, { hc, panes, terminals, readTextFile }); depo.clear(); });
  depo.clear();
  h.panes = () => [{ terminal: "t1", tab: "a" }, { terminal: "t2", tab: "a" }];
  h.terminals = () => [ajan("t1"), ajan("t2")];
  const guncel = { ...gorev, yazanAjan: "t2", soru: { ...gorev.soru, ajan: null } };
  h.readTextFile = async () => yaz({ ...pano, gorevler: [guncel] });
  let gonderim = 0;
  h.hc = async () => { gonderim++; return { code: 0, stderr: "" }; };
  const erisim = { degistir: async () => ({}) };
  await assert.rejects(soruYanitla(cx, erisim, "/p", gorev, "Evet", "t1"), /Görev başka ajana geçti/);
  await assert.rejects(soruYanitla(cx, erisim, "/p", gorev, "Evet", null), /Görev başka ajana geçti/);
  assert.equal(gonderim, 0);
  await soruYanitla(cx, erisim, "/p", gorev, "Evet", "t2");
  assert.equal(gonderim, 1);
});

test("başka projedeki canlı ajan başlatmayı engeller ve devam rolü sayılmaz", (t) => {
  const { panes, terminals } = h;
  t.after(() => { Object.assign(h, { panes, terminals }); });
  h.panes = () => [{ terminal: "t1", tab: "a" }, { terminal: "t2", tab: "b" }];
  h.terminals = () => [ajan("t1"), ajan("t2"), ajan("t3", "t2")];
  assert.equal(bagliAjanDurumu("/p", "t1"), "proje");
  assert.equal(bagliAjanDurumu("/p", "t2"), "baska");
  assert.equal(bagliAjanDurumu("/p", "t3"), "baska");
  assert.equal(bagliAjanDurumu("/p", "t4"), null);
  assert.deepEqual(devamRolleri({ ...gorev, yazanAjan: "t2" }, ajanBul), []);
  assert.deepEqual(devamRolleri({ ...gorev, yazanAjan: "t4" }, ajanBul), ["yazan"]);
});

test("arama komutu ikinci pencere açmak yerine mevcut aramayı kapatır", async (t) => {
  const { araAc, araAcik, araKapandi } = await import("../paket/mods/agent-paddock/ortak/git.js");
  const olusan = [];
  const kapanan = [];
  const oturum = new Map();
  globalThis.sessionStorage = {
    getItem: (k) => oturum.get(k) ?? null,
    setItem: (k, v) => oturum.set(k, v),
    removeItem: (k) => oturum.delete(k),
  };
  h.openOverlay = (spec) => { olusan.push(spec); return `arama-${olusan.length}`; };
  h.closeOverlay = (id) => kapanan.push(id);
  t.after(() => { delete globalThis.sessionStorage; delete h.openOverlay; delete h.closeOverlay; });

  oturum.set("agent-paddock.araPenceresi", "eski-kimlik");
  araAc();
  assert.equal(araAcik(), "arama-1");
  assert.equal(olusan[0].props.parca, "ara");
  araAc();
  assert.deepEqual(kapanan, ["arama-1"]);
  assert.equal(olusan.length, 1);
  assert.equal(araAcik(), null);
  araAc();
  araKapandi("arama-1");
  assert.equal(araAcik(), "arama-2");
  araKapandi("arama-2");
  assert.equal(araAcik(), null);
});

test("arama yeni bildirimleri bekletir ve kart ölçüden sonra köşeye yerleşir", async (t) => {
  const { Bildirimler } = await import("../paket/mods/agent-paddock/ortak/bildirimler.js");
  const eski = { ...h };
  const acilan = [];
  const kapanan = [];
  const oturum = new Map([["agent-paddock.araPenceresi", JSON.stringify({ id: "arama", son: Date.now() + 10000 })]]);
  globalThis.sessionStorage = { getItem: (k) => oturum.get(k) ?? null, removeItem: (k) => oturum.delete(k) };
  globalThis.window = { viewport_size: () => ({ width: 1100, height: 700 }) };
  Object.assign(h, {
    window: () => ({ visible: true }),
    settings: () => ({ zoom: 1 }),
    etkinEkran: () => "kullanim",
    seciliProje: () => null,
    focused: () => null,
    projeler: () => [{ yol: "/p", ad: "Proje", spaceler: ["s1"] }],
    openOverlay: (spec) => { acilan.push(spec); return `bildirim-${acilan.length}`; },
    closeOverlay: (id) => kapanan.push(id),
  });
  t.after(() => {
    for (const k of Object.keys(h)) if (!Object.hasOwn(eski, k)) delete h[k];
    Object.assign(h, eski);
    delete globalThis.sessionStorage;
    delete globalThis.window;
    depo.clear();
  });

  const bildirimler = new Bildirimler();
  bildirimler.erisim = { esitle() {}, oku: () => ({ durum: "dolu", gorevler: [{ yol: "/p", gorev }] }) };
  bildirimler.tik(cx);
  assert.equal(acilan.length, 0);
  oturum.set("agent-paddock.araPenceresi", JSON.stringify({ id: "arama", son: Date.now() - 1 }));
  bildirimler.tik(cx);
  assert.equal(oturum.has("agent-paddock.araPenceresi"), false);
  assert.equal(acilan[0].props.icerikBoyu, null);
  assert.equal(acilan[0].width, 400);
  assert.equal(acilan[0].height, undefined);
  depo.set("OLCU", { ornek: acilan[0].props.ornek, boy: 140, hata: null });
  bildirimler.tik(cx);
  assert.deepEqual(acilan[1].at, { x: 688, y: 548 });
  assert.equal(acilan[1].kind, "window");
  assert.deepEqual(kapanan, ["bildirim-1"]);
  bildirimler.tik(cx);
  assert.equal(acilan.length, 2);
});
