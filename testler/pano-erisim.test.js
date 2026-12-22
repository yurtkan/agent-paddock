import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { kabukYolu } from "../paket/mods/agent-paddock/cekirdek/kabuk.js";
import { ayir, bagla, bosPano, coz, devret, ekle, olcutIsaretle, sor, yanitlaSoru, yaz } from "../paket/mods/agent-paddock/cekirdek/pano.js";
import { dilAyarla } from "../paket/mods/agent-paddock/cekirdek/dil.js";

dilAyarla("tr");

const panoKomutu = fileURLToPath(new URL("../paket/mods/agent-paddock/araclar/pano.mjs", import.meta.url));
const calistir = promisify(execFile);

// Her test kendi proje ve ev klasöründe: ~/.agent-paddock'e dokunulmaz.
async function ortam(t) {
  const [proje, ev] = await Promise.all(["proje", "ev"].map((ad) => mkdtemp(join(tmpdir(), `agent-paddock-${ad}-`))));
  t.after(() => Promise.all([proje, ev].map((k) => rm(k, { recursive: true, force: true }))));
  const env = { ...process.env, HOME: ev, USERPROFILE: ev };
  delete env.HC_TERMINAL_ID;
  const komut = (argumanlar, ek = {}) => calistir(process.execPath, [panoKomutu, "--proje", proje, ...argumanlar], { env: { ...env, ...ek }, timeout: 15_000 });
  const metin = () => readFile(join(proje, ".herdr", "pano.json"), "utf8");
  return {
    proje, ev, komut, metin,
    // Komutun tek bir dosya çağrısını bozar: kod, node:fs'i saran modül gövdesidir.
    bozuk: async (kod, argumanlar) => {
      const dosya = join(ev, "bozuk.mjs");
      await writeFile(dosya, `import fs from "node:fs";\nimport { syncBuiltinESMExports } from "node:module";\n${kod}\nsyncBuiltinESMExports();\n`);
      return komut(argumanlar, { NODE_OPTIONS: `--import ${pathToFileURL(dosya)}` });
    },
    islem: async (ad, ...args) => JSON.parse((await komut(["islem", JSON.stringify({ ad, args })])).stdout),
    geriAl: async (kimlik) => JSON.parse((await komut(["geri-al", kimlik])).stdout),
    pano: async () => coz(await metin()),
  };
}
const adlar = async (o) => (await o.pano()).gorevler.map((g) => g.ad);
const hata = (ileti) => (e) => e.stderr.includes(ileti);

test("islem kilit altında uygular, özet ve yeni görev numarası döner", async (t) => {
  const o = await ortam(t);
  const ekleme = await o.islem("ekle", { ad: "Bir" });
  assert.equal(ekleme.no, 1);
  assert.match(ekleme.kimlik, /^[0-9a-f-]{36}$/);
  const tasima = await o.islem("tasi", 1, "denetim");
  assert.deepEqual(Object.keys(tasima).sort(), ["kimlik", "ozet"]);
  assert.equal((await o.pano()).gorevler[0].asama, "denetim");
});

test("izinsiz ya da geçersiz işlem çalışmaz ve klasör açmaz", async (t) => {
  const o = await ortam(t);
  for (const ad of ["bosPano", "constructor", "toString", "yaz"]) await assert.rejects(o.islem(ad), hata("not allowed"));
  await assert.rejects(o.islem("tasi", 9, "bitti"), hata("T-9 not found"));
  await assert.rejects(stat(join(o.proje, ".herdr")), { code: "ENOENT" });
});

const geriDosyalari = async (o) => readdir(join(o.ev, ".agent-paddock", "geri")).catch(() => []);

test("geri alma sırayla çalışır ve sonNo düşmez", async (t) => {
  const o = await ortam(t);
  const bir = await o.islem("ekle", { ad: "Bir" });
  const iki = await o.islem("ekle", { ad: "İki" });
  await o.geriAl(iki.kimlik);
  assert.deepEqual(await adlar(o), ["Bir"]);
  assert.equal((await o.pano()).sonNo, 2);
  // sonNo yükseldiği halde bir önceki adım hâlâ geri alınabilir.
  await o.geriAl(bir.kimlik);
  assert.deepEqual(await adlar(o), []);
  assert.equal((await o.pano()).sonNo, 2);
  assert.equal((await o.islem("ekle", { ad: "Üç" })).no, 3);
});

test("geri alma kaydı işlem kimliğiyle saklanır; yol ve özet eşleşmezse reddedilir", async (t) => {
  const o = await ortam(t);
  const baska = await ortam(t);
  const adim = await o.islem("ekle", { ad: "Biz" });
  const dosya = join(o.ev, ".agent-paddock", "geri", `${adim.kimlik}.json`);
  const kayit = JSON.parse(await readFile(dosya, "utf8"));
  assert.deepEqual(Object.keys(kayit).sort(), ["onceki", "ozet", "yol"]);
  assert.equal(kayit.ozet, adim.ozet);
  assert.deepEqual(coz(kayit.onceki).gorevler, []);
  // Aynı içerikli başka pano: kimlik o panoya ait değil.
  await baska.islem("ekle", { ad: "Biz" });
  await writeFile(join(baska.ev, ".agent-paddock", "geri", `${adim.kimlik}.json`), JSON.stringify(kayit));
  await assert.rejects(baska.geriAl(adim.kimlik), hata("belongs to another board"));
  await o.komut(["ekle", "Başkası"]);
  await assert.rejects(o.geriAl(adim.kimlik), hata("The board changed in the meantime"));
  assert.deepEqual(await adlar(o), ["Biz", "Başkası"]);
  await assert.rejects(o.geriAl("../x"), hata("Invalid undo ID"));
});

test("yanitlaSoru geri alma kaydı yazmaz", async (t) => {
  const o = await ortam(t);
  await o.komut(["ekle", "İş"]);
  await o.komut(["sor", "1", "Hazır mı?"]);
  const { zaman, metin } = (await o.pano()).gorevler[0].soru;
  const yanit = await o.islem("yanitlaSoru", 1, zaman, metin);
  assert.equal(yanit.kimlik, undefined);
  assert.equal((await o.pano()).gorevler[0].soru, null);
  assert.deepEqual(await geriDosyalari(o), []);
});

test("geri alma sınırı proje başına 20; budanan adım ayrı iletiyle reddedilir", async (t) => {
  const o = await ortam(t);
  const ilk = await o.islem("ekle", { ad: "İlk" });
  for (let i = 0; i < 22; i++) await o.islem("ekle", { ad: `G${i}` });
  assert.equal((await geriDosyalari(o)).length, 20);
  await assert.rejects(o.geriAl(ilk.kimlik), hata("This step can no longer be undone"));
  // Aynı ev klasörünü paylaşan ikinci proje ilkinin kayıtlarını budamaz.
  const ikinci = await ortam(t);
  const env = { HOME: o.ev, USERPROFILE: o.ev };
  await ikinci.komut(["islem", JSON.stringify({ ad: "ekle", args: [{ ad: "Başka" }] })], env);
  assert.equal((await geriDosyalari(o)).length, 21);
});

test("yalnızca sonNo değiştiyse geri alma reddedilir", async (t) => {
  const o = await ortam(t);
  const bir = await o.islem("ekle", { ad: "Bir" });
  await o.komut(["ekle", "Geçici"]);
  await o.komut(["sil", "2"]);
  await assert.rejects(o.geriAl(bir.kimlik), hata("The board changed in the meantime"));
});

test("geri almadan sonra yeni işlem ve art arda geri alma çalışır", async (t) => {
  const o = await ortam(t);
  const bir = await o.islem("ekle", { ad: "Bir" });
  const iki = await o.islem("ekle", { ad: "İki" });
  await o.geriAl(iki.kimlik);
  const uc = await o.islem("ekle", { ad: "Üç" });
  await o.geriAl(uc.kimlik);
  await o.geriAl(bir.kimlik);
  assert.deepEqual(await adlar(o), []);
});

test("aynı anda iki işlem ve geri alma sonrasında zincir sonuna kadar geri alınır", async (t) => {
  for (let tur = 0; tur < 3; tur++) {
    const o = await ortam(t);
    const bir = await o.islem("ekle", { ad: "Bir" });
    const [iki, uc, geri] = await Promise.allSettled([
      o.islem("ekle", { ad: "İki" }), o.islem("ekle", { ad: "Üç" }), o.geriAl(bir.kimlik),
    ]);
    if (geri.status === "rejected") assert.ok(geri.reason.stderr.includes("The board changed in the meantime"), geri.reason.stderr);
    const kimlikler = { İki: iki.value.kimlik, Üç: uc.value.kimlik };
    for (const ad of (await adlar(o)).reverse()) await o.geriAl(kimlikler[ad] ?? bir.kimlik);
    assert.deepEqual(await adlar(o), []);
    assert.deepEqual(await geriDosyalari(o), []);
  }
});

test("geri alma kaydı yazılamazsa işlem yine başarılıdır", async (t) => {
  const o = await ortam(t);
  await mkdir(join(o.ev, ".agent-paddock"));
  await writeFile(join(o.ev, ".agent-paddock", "geri"), "klasör değil");
  const sonuc = await o.islem("ekle", { ad: "Bir" });
  assert.equal(sonuc.kimlik, undefined);
  assert.deepEqual(await adlar(o), ["Bir"]);
});

test("başarısız pano yazımı geri alma kaydı bırakmaz ve budamaz", async (t) => {
  const o = await ortam(t);
  for (let i = 0; i < 20; i++) await o.islem("ekle", { ad: `G${i}` });
  const once = (await geriDosyalari(o)).sort();
  await assert.rejects(o.bozuk(`const asil = fs.renameSync;
fs.renameSync = (a, b) => { if (String(b).endsWith("pano.json")) throw Object.assign(new Error("x"), { code: "EIO" }); return asil(a, b); };`,
  ["islem", JSON.stringify({ ad: "ekle", args: [{ ad: "Yazılamaz" }] })]), hata("EIO"));
  assert.deepEqual((await geriDosyalari(o)).sort(), once);
});

test("geri alma, kayıt silinemese de başarılıdır", async (t) => {
  const o = await ortam(t);
  const bir = await o.islem("ekle", { ad: "Bir" });
  await o.bozuk(`const asil = fs.unlinkSync;
fs.unlinkSync = (a) => { if (String(a).endsWith("${bir.kimlik}.json")) throw Object.assign(new Error("x"), { code: "EIO" }); return asil(a); };`,
  ["geri-al", bir.kimlik]);
  assert.deepEqual(await adlar(o), []);
  assert.equal((await geriDosyalari(o)).length, 1);
});

test("iki yazıcı aynı anda yazınca hiçbir değişiklik kaybolmaz", async (t) => {
  const o = await ortam(t);
  await Promise.all(Array.from({ length: 6 }, (_, i) => [
    o.islem("ekle", { ad: `uygulama-${i}` }),
    o.komut(["ekle", `komut-${i}`]),
  ]).flat());
  const pano = await o.pano();
  assert.equal(pano.gorevler.length, 12);
  assert.equal(pano.sonNo, 12);
});

test("bozuk panoya islem yazmaz", async (t) => {
  const o = await ortam(t);
  await o.islem("ekle", { ad: "Bir" });
  await writeFile(join(o.proje, ".herdr", "pano.json"), "{");
  await assert.rejects(o.islem("ekle", { ad: "İki" }), hata("invalid JSON"));
  assert.equal(await o.metin(), "{");
});

test("sor çağıranın adresini yazar; eski soru kaydı geçerlidir", async (t) => {
  const o = await ortam(t);
  await o.komut(["ekle", "İş"]);
  await o.komut(["sor", "1", "Hazır mı?"], { HC_TERMINAL_ID: "t7" });
  assert.equal((await o.pano()).gorevler[0].soru.ajan, "t7");
  await o.komut(["sor", "1", "Kesin mi?"]);
  const pano = await o.pano();
  assert.equal(pano.gorevler[0].soru.ajan, null);
  delete pano.gorevler[0].soru.ajan;
  assert.doesNotThrow(() => coz(yaz(pano)));
});

test("yanitlaSoru yeni soruyu silmez", () => {
  const pano = sor(ekle(bosPano(), { ad: "İş" }, 1), 1, "Bir?", [], 2);
  assert.equal(yanitlaSoru(pano, 1, 2, "Başka?", 3), pano);
  assert.equal(yanitlaSoru(pano, 1, 9, "Bir?", 3), pano);
  assert.equal(yanitlaSoru(pano, 1, 2, "Bir?", 3).gorevler[0].soru, null);
});

test("ayir, devret ve olcutIsaretle", () => {
  let pano = ekle(bosPano(), { ad: "İş", olcut: [{ ad: "Test", tamam: false }] }, 1);
  pano = bagla(bagla(pano, 1, "yazan", "t1", 2), 1, "denetleyen", "t2", 3);
  const ayrik = coz(yaz(ayir(pano, 1, "yazan", 4))).gorevler[0];
  assert.deepEqual([ayrik.yazanAjan, ayrik.denetleyenAjan], [null, "t2"]);
  const devir = devret(pano, 1, { arac: "codex", model: "m" }, null, 4).gorevler[0];
  assert.deepEqual([devir.yazan.arac, devir.yazanAjan], ["codex", null]);
  assert.equal(devret(pano, 1, null, "t9", 4).gorevler[0].yazanAjan, "t9");
  assert.equal(olcutIsaretle(pano, 1, 0, "Test", true, 4).gorevler[0].olcut[0].tamam, true);
  assert.throws(() => olcutIsaretle(pano, 1, 0, "Başka", true, 4), /Ölçütler değişti/);
});

test("kabuk kaçışı: tek tırnak ve Windows reddi", async () => {
  const yol = "/tmp/a'b $(echo x) `y` \"z\" %P%";
  const { stdout } = await calistir("/bin/sh", ["-c", `printf %s ${kabukYolu(yol, "macos")}`]).catch((e) => {
    if (e.code === "ENOENT") return { stdout: yol };
    throw e;
  });
  assert.equal(stdout, yol);
  assert.equal(kabukYolu("C:\\Projeler\\a b", "windows"), '"C:\\Projeler\\a b"');
  for (const kotu of ['"', "%", "$", "`"]) assert.throws(() => kabukYolu(`C:\\a${kotu}`, "windows"), /güvenle yazılamıyor/);
});

test("Windows yolunda sondaki ters eğik çizgi kapanış tırnağını kaçırmaz", () => {
  assert.equal(kabukYolu("C:\\", "windows"), '"C:\\\\"');
  assert.equal(kabukYolu("C:\\a b\\", "windows"), '"C:\\a b\\\\"');
  assert.equal(kabukYolu("C:\\a", "windows"), '"C:\\a"');
});

test("eski .kokpit klasöründeki geri alma kaydı taşınır ve kullanılır", async (t) => {
  const o = await ortam(t);
  const ekleme = await o.islem("ekle", { ad: "Bir" });
  await rename(join(o.ev, ".agent-paddock"), join(o.ev, ".kokpit"));
  await o.geriAl(ekleme.kimlik);
  assert.deepEqual(await adlar(o), []);
  await assert.rejects(stat(join(o.ev, ".kokpit", "geri")), { code: "ENOENT" });
});
