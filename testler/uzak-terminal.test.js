import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

const taklit = globalThis.uzakTerminalTaklit = {};
const modul = (icerik) => "data:text/javascript," + encodeURIComponent(icerik);
const yonlendir = (adlar, ek = "") => modul(adlar.map((ad) =>
  `export const ${ad} = (...a) => globalThis.uzakTerminalTaklit.${ad}(...a);`).join("\n") + ek);
const proje = yonlendir(["ekranaGit", "projeSec", "projeAc", "projeBul", "projeKaydet", "seciliProje", "listeDurumu",
  "anahtarYol", "platform", "duzendekiEkran", "yeniKimlik", "govdeSec", "spaceSec", "kapatildiMi", "yerelSpaceler", "guncelSpaceler", "ajanMenusuAc"], "\nexport const EKRANLAR = [], ALAN_KLASORLERI = 'alanlar';");
const moduller = {
  herdr: yonlendir(["exec", "machines", "spaces", "run", "shared", "setShared", "notify", "window", "panes", "checking", "home", "readTextFile"]),
  "../ortak/proje.js": proje,
  "../ortak/git.js": modul("export const gitKoku = null;"),
  "../ortak/pano.js": modul("export const dosyaYolu = null;"),
  "gpui-kit": modul("export const div = null;"),
  "gpui-base": modul("export const Button = null, h_flex = null, ScrollHandle = null;"),
  "../ortak/tema.js": modul("export const renk = null, OLCU = {};"),
  "../ortak/parcalar.js": modul("export const ajanAdi = null, aracKaresi = null, ikon = null, camAcik = () => false, camAlan = (el) => el, camKart = (el) => el, camSatir = (el) => el, hap = () => 8, kose = () => 8;"),
  "../ortak/kapat.js": modul("export const kapatIste = null;"),
  "./bolme.js": modul("export const bolmeDugmeleri = null;"),
};
registerHooks({
  resolve: (ad, baglam, sonraki) => (Object.hasOwn(moduller, ad)
    ? { url: moduller[ad], shortCircuit: true } : sonraki(ad, baglam)),
});

const { default: Nobet, terminalGovdesi, uzakAjanlariSec, uzakTerminalKapsami } =
  await import("../paket/mods/agent-paddock/ekranlar/nobet.js");
const { default: Sekmeler } = await import("../paket/mods/agent-paddock/ekranlar/sekmeler.js");

const yerel = { id: "s1", machine: null, active: false, folder: "/proje", tabs: [{ id: "yerel-tab", active: true }] };
const yerelDiger = { id: "s2", machine: null, active: false, folder: "/proje", tabs: [{ id: "yerel-diger", active: true }] };
const etkin = { id: "uzak/s1", machine: "uzak", active: true, tabs: [{ id: "uzak/t1", active: true }] };
const ayniMakine = { id: "uzak/s2", machine: "uzak", tabs: [{ id: "uzak/t2", active: true }] };
const baskaMakine = { id: "baska/s1", machine: "baska", tabs: [{ id: "baska/t1", active: true }] };
const makineler = [{ name: "uzak", layout: "ready" }, { name: "baska", layout: "ready" }];
const alanlar = [yerel, yerelDiger, etkin, ayniMakine, baskaMakine];
const yerelProje = { spaceler: ["s1", "s2"] };

test("uzak sekmeler etkin alana, Açık ajanlar aynı makinenin bütün alanlarına ait", () => {
  const uzak = uzakTerminalKapsami(alanlar, makineler, null);
  assert.equal(uzak.alan, etkin);
  assert.deepEqual(uzak.alanlar, [etkin, ayniMakine]);
  assert.deepEqual(new Sekmeler().sekmeler(null, uzak), etkin.tabs);
  const ajanlar = alanlar.map((s) => ({ space: s.id }));
  assert.deepEqual(uzakAjanlariSec(uzak, ajanlar), [{ space: "uzak/s1" }, { space: "uzak/s2" }]);
  assert.deepEqual(terminalGovdesi({ uzak, etkin, yerelDurum: "loading" }), { govde: "main" });
});

test("yerel proje ve Bu bilgisayar mevcut yerel sekme ve gövde kurallarını kullanır", () => {
  const sekmeler = new Sekmeler();
  assert.equal(uzakTerminalKapsami(alanlar, makineler, yerelProje), null);
  assert.deepEqual(terminalGovdesi({ uzak: null, etkin, secili: yerelProje, yerelDurum: "ready" }),
    { govde: "terminal-bos", space: "s1" });

  const yerelEtkin = { ...yerel, active: true };
  const donus = [yerelEtkin, yerelDiger, { ...etkin, active: false }, ayniMakine, baskaMakine];
  taklit.yerelSpaceler = () => donus.filter((s) => !s.machine);
  taklit.anahtarYol = (yol) => yol;
  assert.equal(uzakTerminalKapsami(donus, makineler, null, "uzak"), null);
  assert.deepEqual(sekmeler.sekmeler(null, null), [{ id: "yerel-tab", active: true }, { id: "yerel-diger", active: false }]);
  assert.deepEqual(sekmeler.sekmeler({ spaceler: ["s1"] }, null), [{ id: "yerel-tab", active: true }]);
  assert.deepEqual(terminalGovdesi({ uzak: null, etkin: yerelEtkin, yerelDurum: "ready" }), { govde: "main" });
});

test("uzak bağlantı kesildiğinde eski sekme ve ajanlar görünmez, tekrar bağlanınca gövde açılır", () => {
  for (const durum of ["loading", "unavailable"]) {
    const uzak = uzakTerminalKapsami(alanlar, [{ name: "uzak", layout: durum }], null);
    assert.equal(uzak.durum, durum);
    assert.equal(uzak.alan, null);
    assert.deepEqual(new Sekmeler().sekmeler(null, uzak), []);
    assert.deepEqual(uzakAjanlariSec(uzak, [{ space: etkin.id }]), []);
    assert.deepEqual(terminalGovdesi({ uzak, etkin, yerelDurum: "ready" }), { govde: "terminal-bos" });
  }
  const makineListesi = [{ name: "uzak", layout: "unavailable" }];
  const ayrilmis = uzakTerminalKapsami([yerel, baskaMakine], makineListesi, null, "uzak");
  assert.equal(ayrilmis.durum, "unavailable");
  assert.equal(ayrilmis.makine, "uzak");
  assert.deepEqual(terminalGovdesi({ uzak: uzakTerminalKapsami(alanlar, makineler, null), etkin }), { govde: "main" });
});

test("nöbet etkin uzak alanı kaybederse makineyi hatırlar, yerel seçime dönünce unutur", (t) => {
  const depo = new Map();
  t.after(() => { delete globalThis.sessionStorage; });
  globalThis.sessionStorage = {
    getItem: (k) => depo.get(k) ?? null,
    setItem: (k, v) => depo.set(k, v),
    removeItem: (k) => depo.delete(k),
  };
  let anlik = alanlar;
  let durum = makineler;
  const govdeler = [];
  Object.assign(taklit, {
    spaces: () => anlik, guncelSpaceler: () => anlik, machines: () => durum, seciliProje: () => null, listeDurumu: () => "ready",
    govdeSec: (govde) => govdeler.push(govde),
  });
  const nobet = new Nobet();
  nobet.uygula();
  nobet.esitle();
  anlik = [yerel];
  durum = [];
  nobet.uygula();
  assert.deepEqual([...depo.values()], ["uzak"]);
  nobet.esitle();
  anlik = [{ ...yerel, active: true }];
  nobet.uygula();
  nobet.esitle();
  assert.equal(depo.size, 0);
  assert.deepEqual(govdeler, ["main", "terminal-bos", "main"]);
});
