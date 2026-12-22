import { test } from "node:test";
import assert from "node:assert/strict";
import { Gecmis, sirada } from "../paket/mods/agent-paddock/cekirdek/gecmis.js";

test("yazımlar proje başına çağrı sırasıyla geçmişe girer; hata kuyruğu durdurmaz", async () => {
  const gecmis = new Gecmis();
  let birak;
  const bekle = new Promise((r) => { birak = r; });
  const yaz = (kimlik, once) => sirada("/p", async () => {
    await once;
    gecmis.ekle({ yol: "/p", kimlik });
  });
  const isler = [yaz("yavas", bekle), sirada("/p", async () => { throw new Error("x"); }), yaz("hizli")];
  // Başka proje beklemez.
  await sirada("/q", async () => gecmis.ekle({ yol: "/q", kimlik: "q" }));
  birak();
  await assert.rejects(isler[1]);
  await Promise.all([isler[0], isler[2]]);
  assert.deepEqual(gecmis.adimlar.map((a) => a.kimlik), ["q", "yavas", "hizli"]);
});

test("geçici hata geçmişi silmez; yalnızca pano değiştiyse o projenin adımları silinir", async () => {
  const gecmis = new Gecmis();
  for (const [yol, kimlik] of [["/p", "1"], ["/q", "2"], ["/p", "3"]]) gecmis.ekle({ yol, kimlik });
  gecmis.ekle({ yol: "/p" });
  const kimlikler = () => gecmis.adimlar.map((a) => a.kimlik);
  await assert.rejects(gecmis.geriAl("/p", async () => { throw new Error("Pano kilidi alınamadı"); }));
  assert.deepEqual(kimlikler(), ["1", "2", "3"]);
  assert.equal(await gecmis.geriAl("/p", async (a) => assert.equal(a.kimlik, "3")), true);
  assert.deepEqual(kimlikler(), ["1", "2"]);
  await assert.rejects(gecmis.geriAl("/p", async () => { throw new Error("Pano bu arada değişti"); }));
  assert.deepEqual(kimlikler(), ["2"]);
  assert.equal(await gecmis.geriAl("/p", async () => assert.fail()), false);
});

test("budanan kayıtta yalnızca o adım geçmişten çıkar", async () => {
  const gecmis = new Gecmis();
  for (const kimlik of ["1", "2"]) gecmis.ekle({ yol: "/p", kimlik });
  await assert.rejects(gecmis.geriAl("/p", async () => { throw new Error("Bu adım artık geri alınamıyor"); }));
  assert.deepEqual(gecmis.adimlar.map((a) => a.kimlik), ["1"]);
});
