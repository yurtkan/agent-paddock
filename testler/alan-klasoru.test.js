import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { alanKlasoru } from "../paket/mods/agent-paddock/cekirdek/alan-klasoru.js";

test("en derin aday seçilir ve ev alt klasörleri yutmaz", () => {
  const ev = "/ev";
  const folder = "/eski-proje";
  const sec = (cwd, kok, kayitli = []) => alanKlasoru({ cwd, kok, kayitli, ev, folder, platform: "macos" });
  assert.equal(sec(null), folder);
  assert.equal(sec("/ev", "/ev", [ev]), ev);
  assert.equal(sec("/ev/deneme", "/ev", [ev]), "/ev/deneme");
  assert.equal(sec("/a/bc", null, ["/a/b"]), "/a/bc");
  assert.equal(sec("/a/bc", null, ["/"]), "/");
  assert.equal(sec("/a/dis/ic/src", "/a/dis/ic", ["/a/dis"]), "/a/dis/ic");
  assert.equal(sec("/a/dis/ic/src", "/a/dis", ["/a/dis/ic", "/a"]), "/a/dis/ic");
  assert.equal(sec("/bag/src", "/gercek/depo", ["/bag"]), "/gercek/depo");
  assert.equal(alanKlasoru({ cwd: "C:\\Ev\\Proje\\src", folder, kayitli: ["c:/ev", "c:/ev/proje/"], ev: "c:/EV", platform: "windows" }), "c:/ev/proje/");
});

const taklit = globalThis.alanKlasoruTaklit = {};
const modul = (icerik) => "data:text/javascript," + encodeURIComponent(icerik);
const herdr = modul(["checking", "home", "exec", "spaces", "panes", "shared", "setShared", "window", "readTextFile",
  "machines", "run", "agents", "layout", "openOverlay", "closeOverlay", "terminals", "settings", "appHome", "writeTextFile",
  "hc", "watchFolder", "notify"].map((ad) => `export const ${ad} = (...a) => globalThis.alanKlasoruTaklit.${ad}(...a);`).join("\n"));
registerHooks({
  resolve(ad, baglam, sonraki) {
    if (ad === "herdr") return { url: herdr, shortCircuit: true };
    if (ad.endsWith("/tema.js") || ad === "./tema.js") return {
      url: modul("export const OLCU = {}, TEMA = 'tema';"), shortCircuit: true,
    };
    return sonraki(ad, baglam);
  },
});

const { default: Nobet } = await import("../paket/mods/agent-paddock/ekranlar/nobet.js");
const { guncelSpaceler, yerelSpaceler, projeBul } = await import("../paket/mods/agent-paddock/ortak/proje.js");

test("eski-proje alanı Git kökü öğrenilince yeni-proje'a geçer ve kısa gezintiyi yok sayar", async (t) => {
  let simdi = 0;
  let kontrol = true;
  t.mock.method(Date, "now", () => simdi);
  const oturumOzelligi = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  t.after(() => {
    if (oturumOzelligi) Object.defineProperty(globalThis, "sessionStorage", oturumOzelligi);
    else delete globalThis.sessionStorage;
  });
  const oturum = new Map();
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: {
    getItem: (k) => oturum.get(k) ?? null, setItem: (k, v) => oturum.set(k, v), removeItem: (k) => oturum.delete(k),
  } });
  const alan = { id: "s", folder: "/eski-proje", branch: "eski", active: true, tabs: [{ id: "ilk" }, { id: "ikinci" }] };
  const uzak = { id: "u", folder: "/uzak", machine: "sunucu", tabs: [] };
  const bolme = { tab: "ilk", terminal: "ilk-terminal", cwd: "/eski-proje", branch: "sky" };
  const depo = new Map([["agent-paddock.projeler", ["/elle"]], ["agent-paddock.proje", "/eski-proje"]]);
  const aramalar = [];
  const yazilanlar = [];
  let geciken;
  Object.assign(taklit, {
    checking: () => kontrol, home: () => "/ev", spaces: () => [alan, uzak],
    panes: () => [{ tab: "ilk", terminal: null }, bolme, { tab: "ikinci", terminal: "baska", cwd: "/yanlis" }],
    shared: (k) => depo.get(k),
    setShared: (k, v) => { depo.set(k, v); yazilanlar.push(k); },
    window: () => ({ platform: "macos" }), machines: () => [], layout: () => null, run: () => {},
    readTextFile: async (yol) => yol === "/yeni-proje/.herdr/pano.json" ? "{}" : null,
    exec: async (komut, args, { timeout }) => {
      assert.equal(komut, "env");
      assert.equal(timeout, 3000);
      assert.deepEqual(args.slice(-2), ["rev-parse", "--show-toplevel"]);
      const cwd = args.at(-3);
      aramalar.push(cwd);
      if (cwd === "/yeni-proje/src") return new Promise((coz) => { geciken = coz; });
      return { code: 0, stdout: cwd, stderr: "" };
    },
  });
  const nobet = new Nobet();
  const tik = async (zaman) => {
    simdi = zaman;
    nobet.tik();
    await new Promise(setImmediate);
  };
  await tik(0);
  assert.deepEqual(aramalar, []);
  kontrol = false;
  await tik(0);
  assert.equal(yerelSpaceler()[0].branch, "sky");
  const yazim = yazilanlar.length;
  await tik(1000);
  assert.equal(yazilanlar.length, yazim);
  bolme.cwd = "/tmp";
  await tik(2000);
  bolme.cwd = "/eski-proje";
  await tik(4000);
  assert.equal(yerelSpaceler()[0].folder, "/eski-proje");
  assert.deepEqual(depo.get("agent-paddock.projeler"), ["/elle"]);

  bolme.cwd = "/yeni-proje/src";
  bolme.branch = "c1";
  await tik(5000);
  await tik(10000);
  assert.equal(yerelSpaceler()[0].folder, "/eski-proje");
  geciken({ code: 0, stdout: "/yeni-proje\n" });
  await new Promise(setImmediate);
  await tik(11000);
  assert.deepEqual(projeBul("/yeni-proje").spaceler, ["s"]);
  assert.equal(yerelSpaceler()[0].branch, "c1");
  assert.equal(depo.get("agent-paddock.proje"), "/yeni-proje");
  assert.deepEqual(depo.get("agent-paddock.projeler"), ["/elle", "/yeni-proje"]);
  assert.equal(alan.folder, "/eski-proje");
  assert.equal(guncelSpaceler()[1], uzak);

  depo.set("agent-paddock.proje", null);
  bolme.cwd = "/ev";
  await tik(12000);
  await tik(17000);
  assert.equal(yerelSpaceler()[0].folder, "/ev");
  assert.equal(depo.get("agent-paddock.proje"), null);
  assert.deepEqual(depo.get("agent-paddock.projeler"), ["/elle", "/yeni-proje"]);
  assert.deepEqual(aramalar, ["/eski-proje", "/tmp", "/yeni-proje/src", "/ev"]);
});

test("Git hatası önbelleğe kalıcı girmez ve macOS sistem Git'ini deneyebilir", async (t) => {
  let simdi = 0;
  t.mock.method(Date, "now", () => simdi);
  const komutlar = [];
  Object.assign(taklit, {
    checking: () => false,
    exec: async (komut) => {
      komutlar.push(komut);
      if (simdi === 0) throw new Error("zaman aşımı");
      if (komut === "env") return { code: 127, stdout: "" };
      return { code: 0, stdout: "/proje\n" };
    },
  });
  const nobet = new Nobet();
  nobet.kokYokla("/proje/src", "/proje/src", "macos", simdi);
  nobet.kokYokla("/proje/src", "/proje/src", "macos", simdi);
  await new Promise(setImmediate);
  assert.equal(nobet.kokler.get("/proje/src").kok, null);
  simdi = 4999;
  nobet.kokYokla("/proje/src", "/proje/src", "macos", simdi);
  assert.deepEqual(komutlar, ["env"]);
  simdi = 5000;
  nobet.kokYokla("/proje/src", "/proje/src", "macos", simdi);
  await new Promise(setImmediate);
  assert.deepEqual(komutlar, ["env", "env", "/usr/bin/git"]);
  assert.equal(nobet.kokler.get("/proje/src").kok, "/proje");
});
