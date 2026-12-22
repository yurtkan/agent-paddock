import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

const taklit = globalThis.paddockMakineTaklit = {};
const modul = (icerik) => "data:text/javascript," + encodeURIComponent(icerik);
const yonlendir = (adlar) => modul(adlar.map((ad) =>
  `export const ${ad} = (...a) => globalThis.paddockMakineTaklit.${ad}(...a);`).join("\n"));
const proje = yonlendir(["anahtarYol", "ekranaGit", "menuEni", "projeler", "projeSec", "seciliProje",
  "klasorAdi", "platform", "yeniKimlik"]);
const moduller = {
  herdr: yonlendir(["hc", "readTextFile", "openOverlay", "run", "settings", "shared", "setShared", "spaces",
    "exec", "home", "notify", "pickFolder", "closeOverlay", "checking", "writeTextFile"]),
  "gpui-kit": modul("export const div = null;"),
  "gpui-base": modul("export const h_flex = null, v_flex = null, Button = null, InputState = null, Input = null;"),
  "./proje.js": proje,
  "../ortak/proje.js": proje,
  "./kota.js": modul("export const nodeCalistir = null;"),
  "../ortak/tema.js": modul("export const renk = null, OLCU = {};"),
  "./tema.js": modul("export const OLCU = {};"),
  "../ortak/parcalar.js": modul("export const dugme = null, anahtar = null, baslik = null, ikon = null, mesaj = null, iskelet = null, camPencere = null, camAlan = null, hap = () => 8, kose = () => 8;"),
  "./nobet.js": modul('export const surenler = ["istek", "suruyor", "aciliyor"];'),
};

registerHooks({
  resolve: (ad, baglam, sonraki) => (Object.hasOwn(moduller, ad)
    ? { url: moduller[ad], shortCircuit: true } : sonraki(ad, baglam)),
});

const { makineMenuAc, makineSec } = await import("../paket/mods/agent-paddock/ortak/ayarlar.js");
const { default: YeniProje } = await import("../paket/mods/agent-paddock/ekranlar/yeni-proje.js");

test("makine menüsü geçici kayıtları atar ve zoom ölçeğinde düğmenin üstünde açılır", async (t) => {
  const eskiPencere = globalThis.window;
  const acilan = [];
  let is;
  globalThis.window = { viewport_size: () => ({ width: 1400, height: 900 }) };
  t.after(() => {
    if (eskiPencere === undefined) delete globalThis.window;
    else globalThis.window = eskiPencere;
  });
  Object.assign(taklit, {
    hc: async (args) => {
      assert.deepEqual(args, ["machine", "ls", "--json"]);
      return { code: 0, stdout: JSON.stringify({ machines: [
        { name: "geçici", temporary: true }, { name: "s2" }, { name: "s1" }, { name: "s1" },
      ] }) };
    },
    settings: () => ({ zoom: 1.5 }),
    openOverlay: (p) => acilan.push(p),
  });
  const cx = { spawn: (f) => { is = f(); } };
  makineMenuAc(cx);
  await is;
  assert.deepEqual(acilan[0].props.adlar, [null, "s1", "s2"]);
  assert.equal(acilan[0].width, 220);
  assert.equal(acilan[0].height, 187);
  assert.deepEqual(acilan[0].at, { x: 30, y: 900 - (60 + 187) * 1.5 });

  taklit.hc = async () => ({ code: 0, stdout: JSON.stringify({ machines: Array.from({ length: 20 }, (_, i) => ({ name: `s${i}` })) }) });
  makineMenuAc(cx);
  await is;
  assert.equal(acilan[1].height, 320);
});

test("makine seçimi mevcut etkin alanı tercih eder veya yeni alana geçer", () => {
  const cagrilar = [];
  Object.assign(taklit, {
    seciliProje: () => ({ spaceler: ["yerel"] }),
    projeSec: (yol) => cagrilar.push(["proje", yol]),
    spaces: () => [
      { id: "s1/b", machine: "s1" }, { id: "s1/a", machine: "s1", active: true }, { id: "yerel", machine: null },
    ],
    run: (ad, arg) => cagrilar.push([ad, arg]),
    ekranaGit: (ekran) => cagrilar.push(["ekran", ekran]),
  });
  makineSec("s1");
  makineSec("s2");
  makineSec(null);
  assert.deepEqual(cagrilar, [
    ["proje", null], ["space.select", { id: "s1/a" }], ["ekran", "terminal"],
    ["proje", null], ["space.new", { machine: "s2" }], ["ekran", "terminal"],
    ["space.select", { id: "yerel" }], ["ekran", "terminal"],
  ]);
});

function projePenceresi(t) {
  const oturum = new Map();
  const paylasim = new Map();
  const yazilan = [];
  let beklet;
  let is;
  globalThis.sessionStorage = {
    getItem: (k) => oturum.get(k) ?? null,
    setItem: (k, v) => oturum.set(k, v),
    removeItem: (k) => oturum.delete(k),
  };
  t.after(() => { delete globalThis.sessionStorage; });
  Object.assign(taklit, {
    exec: () => new Promise((bitir) => { beklet = bitir; }),
    home: () => "/ev",
    platform: () => "darwin",
    anahtarYol: (yol) => yol,
    shared: (k) => paylasim.get(k),
    setShared: (k, v) => paylasim.set(k, v),
    yeniKimlik: () => 7,
    checking: () => false,
    readTextFile: async () => null,
    writeTextFile: async (yol) => yazilan.push(yol),
  });
  const p = new YeniProje(null, { overlay: "y1" });
  p.yol = { value: () => "/ilk" };
  p.ad = { value: () => "İlk proje" };
  p.adres = { value: () => "https://github.com/a/b" };
  p.hedef = { value: () => "/ikinci" };
  p.klasor = p.hedef;
  const cx = { spawn: (f) => { is = f(cx); }, notify() {} };
  return { p, cx, paylasim, yazilan, coz: async (code) => { beklet({ code }); await is; } };
}

test("klasör hazırlığı gönderim anındaki değerleri kullanır ve ikinci isteği engeller", async (t) => {
  const { p, cx, paylasim, yazilan, coz } = projePenceresi(t);
  p.ekle(cx);
  p.yol = { value: () => "/degisti" };
  p.ad = { value: () => "Değişti" };
  p.pano = false;
  p.indir(cx);
  p.olustur(cx);
  const diger = new YeniProje(null, { overlay: "y2" });
  diger.klasor = p.klasor;
  diger.olustur(cx);
  assert.equal(paylasim.has("agent-paddock.indirme"), false);
  await coz(0);
  assert.deepEqual(yazilan, ["/ilk/.herdr/pano.json"]);
  assert.deepEqual(paylasim.get("agent-paddock.adlar"), { "/ilk": "İlk proje" });
  assert.deepEqual(paylasim.get("agent-paddock.indirme"), {
    tur: "klasor", adres: "", hedef: "/ilk", hazir: true, kimlik: 7, durum: "istek", hata: null,
  });
});

test("kapanan hazırlık geç dönerse yeni proje isteğinin üzerine yazmaz", async (t) => {
  const { p, cx, paylasim, yazilan, coz } = projePenceresi(t);
  p.ekle(cx);
  p.close();
  p.olustur(cx);
  await coz(0);
  assert.deepEqual(yazilan, []);
  assert.equal(paylasim.has("agent-paddock.adlar"), false);
  assert.equal(paylasim.get("agent-paddock.indirme").hedef, "/ikinci");
});
