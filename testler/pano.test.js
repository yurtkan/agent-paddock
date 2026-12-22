import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as bekle } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  bagla, bosPano, coz, duzenle, ekle, gecmis, geriAl, it, sil, sor, tasi, yanitla, yaz,
} from "../paket/mods/agent-paddock/cekirdek/pano.js";
import { dilAyarla } from "../paket/mods/agent-paddock/cekirdek/dil.js";

dilAyarla("tr");

const panoKomutu = fileURLToPath(new URL("../paket/mods/agent-paddock/araclar/pano.mjs", import.meta.url));
const calistir = promisify(execFile);

async function projeHazirla(t) {
  const proje = await mkdtemp(join(tmpdir(), "agent-paddock-pano-"));
  t.after(() => rm(proje, { force: true, recursive: true }));
  const klasor = join(proje, ".herdr");
  await mkdir(klasor);
  return { proje, klasor, yol: join(klasor, "pano.json") };
}

function komut(proje, ...argumanlar) {
  return calistir(process.execPath, [panoKomutu, "--proje", proje, ...argumanlar], { timeout: 15_000 });
}

test("JSON şeması doğrulanır ve tanınmayan alanlar korunur", () => {
  const bos = bosPano();
  const pano = ekle({ ...bos, ekBilgi: true }, {
    ad: "İlk görev",
    yazan: { arac: "claude", model: "sonnet", ekBilgi: 7 },
    olcut: [{ ad: "Testler geçiyor", tamam: false, ekBilgi: 8 }],
  }, 1);
  pano.gorevler[0].ekBilgi = { deger: 9 };
  assert.deepEqual(bos, { surum: 1, sonNo: 0, gorevler: [] });
  assert.match(yaz(pano), /^\{\n  "surum": 1,[\s\S]+\n\}\n$/);
  assert.deepEqual(coz(yaz(pano)), pano);
  assert.deepEqual(coz(yaz(duzenle(pano, 1, { ad: "Yeni ad" }, 2))).gorevler[0], {
    ...pano.gorevler[0], ad: "Yeni ad", degisme: 2,
  });
  assert.throws(() => coz("{"), /geçersiz JSON/);
  assert.throws(() => coz(yaz({ ...pano, surum: 2 })), /sürümü desteklenmiyor/);
  assert.throws(() => coz(yaz({ ...pano, gorevler: [{ ...pano.gorevler[0], asama: "başka" }] })), /aşaması geçersiz/);
  assert.throws(() => coz(yaz({ ...pano, gorevler: [pano.gorevler[0], pano.gorevler[0]] })), /yineleniyor/);
  assert.throws(() => ekle(pano, { ad: "  " }, 2), /boş olamaz/);
  assert.throws(() => ekle(pano, { ad: "a".repeat(121) }, 2), /120 karakter/);
});

test("bitiş zamanı düzenleme ve geri alma boyunca korunur, yeniden bitince güncellenir", () => {
  const plan = ekle(bosPano(), { ad: "Görev" }, 1);
  const bitti = tasi(plan, 1, "bitti", 2);
  const duzenlendi = duzenle(bitti, 1, { ad: "Yeni görev adı" }, 3);
  assert.equal(coz(yaz(duzenlendi)).gorevler[0].bitis, 2);
  assert.equal(duzenlendi.gorevler[0].degisme, 3);

  const acildi = tasi(duzenlendi, 1, "plan", 4);
  assert.equal(acildi.gorevler[0].bitis, undefined);
  assert.equal(geriAl(it(gecmis(), duzenlendi)).pano.gorevler[0].bitis, 2);
  const yenidenBitti = tasi(acildi, 1, "bitti", 5);
  assert.equal(yenidenBitti.gorevler[0].bitis, 5);
  assert.equal(tasi(yenidenBitti, 1, "bitti", 6).gorevler[0].bitis, 5);
});

test("eski tamamlanmış kayıt değişiklik zamanıyla okunur ve ilk düzenlemede bitiş zamanı korunur", () => {
  const pano = tasi(ekle(bosPano(), { ad: "Eski kayıt" }, 1), 1, "bitti", 2);
  delete pano.gorevler[0].bitis;
  const eski = coz(yaz(pano));
  assert.equal(eski.gorevler[0].bitis, undefined);
  assert.equal(duzenle(eski, 1, { ad: "Düzenlendi" }, 3).gorevler[0].bitis, 2);
  assert.throws(() => coz(yaz({ ...pano, gorevler: [{ ...pano.gorevler[0], bitis: -1 }] })), /Görev zamanı geçersiz/);
});

test("bağımlılıklar ilerlemeyi, düzenlemeyi ve silmeyi sınırlar", () => {
  let pano = ekle(bosPano(), { ad: "Önkoşul" }, 1);
  pano = ekle(pano, { ad: "Devam işi", bagimli: [1] }, 2);
  pano = ekle(pano, { ad: "Üçüncü iş", bagimli: [2] }, 3);
  assert.throws(() => tasi(pano, 2, "denetim", 4), { message: "Önce T-1 bitmeli" });
  assert.throws(() => sor(pano, 2, "Hazır mı?", [], 4), { message: "Önce T-1 bitmeli" });
  assert.throws(() => duzenle(pano, 1, { bagimli: [3] }, 4), /döngü/);
  assert.throws(() => duzenle(pano, 1, { bagimli: [1] }, 4), /kendisine/);
  assert.throws(() => ekle(pano, { ad: "Eksik bağımlılık", bagimli: [9] }, 4), /T-9 bulunamadı/);
  assert.throws(() => sil(pano, 1), /T-2 görevi T-1 görevine bağımlı/);

  const ilerleyen = tasi(tasi(pano, 1, "bitti", 4), 2, "denetim", 5);
  assert.equal(ilerleyen.gorevler[1].asama, "denetim");
  assert.equal(pano.gorevler[1].asama, "plan");
  assert.equal(pano.gorevler[1].degisme, 2);
  assert.equal(ekle(sil(ilerleyen, 3), { ad: "Sonraki" }, 6).gorevler.at(-1).no, 4);
});

test("ajan bağlama, soru ve yanıt görev aşamasını korur", () => {
  const pano = tasi(ekle(bosPano(), { ad: "Onay" }, 1), 1, "denetim", 2);
  const bagli = bagla(pano, 1, "denetleyen", "t12", 3);
  const bekleyen = sor(bagli, 1, "Onaylıyor musun?", ["Evet", "Hayır"], 4);
  assert.equal(bekleyen.gorevler[0].asama, "bekliyor");
  assert.equal(bekleyen.gorevler[0].oncekiAsama, "denetim");
  assert.deepEqual(bekleyen.gorevler[0].soru, {
    metin: "Onaylıyor musun?", secenekler: ["Evet", "Hayır"], zaman: 4, onay: false,
  });
  assert.equal(bekleyen.gorevler[0].denetleyenAjan, "t12");
  assert.equal(pano.gorevler[0].denetleyenAjan, null);
  const yeniSoru = sor(bekleyen, 1, "Kesin mi?", [], 5);
  assert.deepEqual(yanitla(yeniSoru, 1, 6).gorevler[0], { ...bagli.gorevler[0], degisme: 6 });
  const biten = tasi(bekleyen, 1, "bitti", 7).gorevler[0];
  assert.equal(biten.soru, null);
  assert.equal(biten.oncekiAsama, null);
});

test("bekliyor aşamasından taşınan görevin sorusu ve önceki aşaması temizlenir", () => {
  const pano = ekle(bosPano(), { ad: "Onay" }, 1);
  const bekleyen = sor(pano, 1, "İlerleyelim mi?", ["Evet"], 2);
  assert.deepEqual(tasi(bekleyen, 1, "bekliyor", 3).gorevler[0].soru, bekleyen.gorevler[0].soru);
  for (const asama of ["plan", "yapiliyor", "denetim", "bitti"]) {
    const sonuc = tasi(bekleyen, 1, asama, 3);
    assert.equal(sonuc.gorevler[0].soru, null);
    assert.equal(sonuc.gorevler[0].oncekiAsama, null);
    assert.throws(() => yanitla(sonuc, 1, 4), /bekleyen sorusu yok/);
  }
});

test("elle beklemeye alınan görev kaydedilip yanıtlandığında önceki aşamasına döner", () => {
  const pano = tasi(ekle(bosPano(), { ad: "Onay" }, 1), 1, "denetim", 2);
  const bekleyen = tasi(pano, 1, "bekliyor", 3);
  assert.equal(bekleyen.gorevler[0].soru, null);
  assert.equal(bekleyen.gorevler[0].oncekiAsama, "denetim");
  const okunan = coz(yaz(tasi(bekleyen, 1, "bekliyor", 4)));
  const sorulu = sor(okunan, 1, "İlerleyelim mi?", ["Evet"], 5);
  assert.deepEqual(yanitla(sorulu, 1, 6).gorevler[0], { ...pano.gorevler[0], degisme: 6 });
  assert.throws(() => coz(yaz({
    ...bekleyen, gorevler: [{ ...bekleyen.gorevler[0], asama: "plan" }],
  })), /önceki aşaması geçersiz/);
});

test("biten önkoşul ancak bağımlı görevler Plan aşamasındaysa geri alınır", () => {
  const pano = ekle(tasi(ekle(bosPano(), { ad: "Önkoşul" }, 1), 1, "bitti", 2),
    { ad: "Devam işi", bagimli: [1] }, 3);
  assert.equal(tasi(pano, 1, "plan", 4).gorevler[0].asama, "plan");
  assert.equal(sor(pano, 1, "Yeniden bakalım mı?", [], 4).gorevler[0].asama, "bekliyor");
  for (const asama of ["yapiliyor", "denetim", "bekliyor", "bitti"]) {
    const ilerleyen = tasi(pano, 2, asama, 4);
    const hata = { message: "Önce T-2 Plan'a alınmalı" };
    assert.throws(() => tasi(ilerleyen, 1, "plan", 5), hata);
    assert.throws(() => sor(ilerleyen, 1, "Yeniden bakalım mı?", [], 5), hata);
    assert.equal(tasi(ilerleyen, 1, "bitti", 5).gorevler[0].asama, "bitti");
  }
});

test("geri alma geçmişi en çok on adım tutar ve eski geçmişi değiştirmez", () => {
  const bos = gecmis();
  let adimlar = bos;
  let pano = bosPano();
  for (let no = 1; no <= 12; no++) {
    adimlar = it(adimlar, pano);
    pano = ekle(pano, { ad: `Görev ${no}` }, no);
  }
  assert.deepEqual(bos, []);
  assert.deepEqual(geriAl(bos), { gecmis: [], pano: null });
  assert.equal(adimlar.length, 10);
  assert.equal(geriAl(adimlar).pano.sonNo, 11);
  for (let no = 11; no >= 2; no--) {
    const sonuc = geriAl(adimlar);
    assert.equal(sonuc.pano.sonNo, no);
    adimlar = sonuc.gecmis;
  }
  assert.deepEqual(adimlar, []);
});

test("bozuk veya geçersiz pano üzerine yazılmaz", async (t) => {
  const { proje, yol, klasor } = await projeHazirla(t);
  const gecersizUtf8 = Buffer.concat([
    Buffer.from('{"surum":1,"sonNo":0,"gorevler":[],"ekBilgi":"'),
    Buffer.from([0xff]),
    Buffer.from('"}\n'),
  ]);
  for (const icerik of ["{ bozuk\n", '{"surum":99}\n', '{"surum":1,"sonNo":0,"gorevler":null}\n', gecersizUtf8]) {
    await writeFile(yol, icerik);
    await assert.rejects(komut(proje, "ekle", "Kaydedilmemeli"), (hata) => {
      assert.equal(hata.code, 1);
      assert.match(hata.stderr, /^(The board|Unsupported board|Invalid board)[^\n]+\n$/);
      return true;
    });
    assert.deepEqual(await readFile(yol), Buffer.from(icerik));
    assert.deepEqual(await readdir(klasor), ["pano.json"]);
  }
});

test("eski kilit devralınır ve aynı anda çalışan 20 ekle süreci görev kaybetmez", async (t) => {
  const { proje, klasor, yol } = await projeHazirla(t);
  await writeFile(join(klasor, "pano.json.lock-eski"),
    JSON.stringify({ bilet: 1, zaman: Date.now() - 60_000 }));
  const adlar = Array.from({ length: 20 }, (_, i) => `Eşzamanlı görev ${i + 1}`);
  const sonuclar = await Promise.all(adlar.map((ad) => komut(proje, "ekle", ad)));
  const pano = coz(await readFile(yol, "utf8"));
  assert.equal(pano.sonNo, 20);
  assert.deepEqual(pano.gorevler.map((gorev) => gorev.no), adlar.map((_, i) => i + 1));
  assert.deepEqual(pano.gorevler.map((gorev) => gorev.ad).sort(), [...adlar].sort());
  for (const [i, sonuc] of sonuclar.entries()) {
    const gorev = pano.gorevler.find((gorev) => gorev.ad === adlar[i]);
    assert.equal(sonuc.stdout, `T-${gorev.no}\n`);
  }
  assert.deepEqual(await readdir(klasor), ["pano.json"]);
});

test("ekle --json yalnızca kaydedilen yeni görevi döndürür", async (t) => {
  const { proje, yol } = await projeHazirla(t);
  assert.equal((await komut(proje, "ekle", "Birinci")).stdout, "T-1\n");
  const { stdout } = await komut(proje, "ekle", "İkinci", "--json", "--bagimli", "1");
  const gorev = JSON.parse(stdout);
  assert.equal(gorev.no, 2);
  assert.equal(gorev.ad, "İkinci");
  assert.deepEqual(coz(await readFile(yol, "utf8")).gorevler[1], gorev);
});

test("yeni boş kilit beklenir, eski yarım kilitler temizlenir", async (t) => {
  const { proje, klasor, yol } = await projeHazirla(t);
  const bosKilit = join(klasor, "pano.json.lock-bos");
  const yarimKilit = join(klasor, "pano.json.lock-yarim");
  const eski = new Date(Date.now() - 60_000);
  await writeFile(bosKilit, "");
  await writeFile(yarimKilit, '{"bilet":');
  await utimes(yarimKilit, eski, eski);
  const ekleme = komut(proje, "ekle", "Kilit sonrası");
  try {
    const son = Date.now() + 5_000;
    while ((await readdir(klasor)).includes("pano.json.lock-yarim")) {
      assert.ok(Date.now() < son, "Eski yarım kilit zamanında temizlenmedi");
      await bekle(15);
    }
    await bekle(60);
    await assert.rejects(readFile(yol), { code: "ENOENT" });
    assert.equal(await readFile(bosKilit, "utf8"), "");
  } finally {
    try {
      await utimes(bosKilit, eski, eski);
    } finally {
      assert.equal((await ekleme).stdout, "T-1\n");
    }
  }
  assert.deepEqual(await readdir(klasor), ["pano.json"]);
});

test("geçici dosya erişim hataları yeniden denenir ve kalıcı hata sınırlanır", async (t) => {
  const { proje, yol } = await projeHazirla(t);
  const sayac = join(proje, "denemeler.json");
  await writeFile(yol, yaz(bosPano()));
  const yukle = `
    import fs from "node:fs";
    import { basename } from "node:path";
    import { syncBuiltinESMExports } from "node:module";
    const hatalar = {};
    const islemler = [
      ["readFileSync", (yol) => yol === process.env.PANO_YOLU, "EACCES"],
      ["renameSync", (_, yol) => yol === process.env.PANO_YOLU, "EPERM"],
      ["unlinkSync", (yol) => typeof yol === "string" && basename(yol).startsWith("pano.json.lock-"), "EBUSY"],
    ];
    for (const [ad, uygun, kod] of islemler) {
      const islem = fs[ad];
      fs[ad] = (...argumanlar) => {
        if (uygun(...argumanlar)) {
          hatalar[ad] = (hatalar[ad] ?? 0) + 1;
          if (hatalar[ad] === 1 || (ad === "readFileSync" && process.env.PANO_KALICI === "1")) {
            throw Object.assign(new Error(kod), { code: kod });
          }
        }
        return islem(...argumanlar);
      };
    }
    syncBuiltinESMExports();
    process.on("exit", () => fs.writeFileSync(process.env.PANO_SAYAC, JSON.stringify(hatalar)));
  `;
  const argumanlar = ["--import", "data:text/javascript," + encodeURIComponent(yukle),
    panoKomutu, "--proje", proje, "ekle", "Yeniden denenen görev"];
  const env = { ...process.env, PANO_YOLU: yol, PANO_SAYAC: sayac, PANO_KALICI: "0" };
  assert.equal((await calistir(process.execPath, argumanlar, { env, timeout: 5_000 })).stdout, "T-1\n");
  const denemeler = JSON.parse(await readFile(sayac, "utf8"));
  for (const ad of ["readFileSync", "renameSync", "unlinkSync"]) assert.ok(denemeler[ad] >= 2, ad);
  await assert.rejects(calistir(process.execPath, argumanlar, {
    env: { ...env, PANO_KALICI: "1" }, timeout: 5_000,
  }), { code: 1, stderr: "Board operation failed (EACCES)\n", stdout: "" });
  const kalici = JSON.parse(await readFile(sayac, "utf8"));
  assert.equal(kalici.readFileSync, 5);
  assert.equal(coz(await readFile(yol, "utf8")).sonNo, 1);
});

test("kayıt tamamlanınca kilit ve geçici dosya temizliği hataları başarıyı değiştirmez", async (t) => {
  const { proje, yol } = await projeHazirla(t);
  const sayac = join(proje, "temizlik.json");
  const yukle = `
    import fs from "node:fs";
    import { basename } from "node:path";
    import { syncBuiltinESMExports } from "node:module";
    const silmeler = new Set();
    fs.unlinkSync = (yol) => {
      silmeler.add(basename(yol));
      throw Object.assign(new Error("EBUSY"), { code: "EBUSY" });
    };
    syncBuiltinESMExports();
    process.on("exit", () => fs.writeFileSync(process.env.PANO_SAYAC, JSON.stringify([...silmeler])));
  `;
  const { stdout, stderr } = await calistir(process.execPath, [
    "--import", "data:text/javascript," + encodeURIComponent(yukle),
    panoKomutu, "--proje", proje, "ekle", "Kaydedilen görev",
  ], { env: { ...process.env, PANO_SAYAC: sayac }, timeout: 5_000 });
  assert.equal(stdout, "T-1\n");
  assert.equal(stderr, "");
  assert.equal(coz(await readFile(yol, "utf8")).gorevler[0].ad, "Kaydedilen görev");
  const silmeler = JSON.parse(await readFile(sayac, "utf8"));
  for (const kalip of [/^\.pano-[a-f0-9-]+\.tmp$/, /^pano\.json\.lock-/, /^\.pano-kilit-/]) {
    assert.ok(silmeler.some((ad) => kalip.test(ad)), String(kalip));
  }
});

test("BOM içeren geçerli pano çekirdek ve komut tarafından okunur", async (t) => {
  const { proje, yol } = await projeHazirla(t);
  const pano = ekle(bosPano(), { ad: "BOM içeren pano" }, 1);
  const metin = "\uFEFF" + yaz(pano);
  await writeFile(yol, metin);
  assert.deepEqual(coz(metin), pano);
  assert.deepEqual(JSON.parse((await komut(proje, "liste", "--json")).stdout), pano);
  assert.equal((await komut(proje, "ekle", "Yeni görev")).stdout, "T-2\n");
  assert.deepEqual(coz(await readFile(yol, "utf8")).gorevler[0], pano.gorevler[0]);
});

test("komutlar görev ekler, aşama değiştirir, soru sorar, yanıtlar ve siler", async (t) => {
  const { proje } = await projeHazirla(t);
  await komut(proje, "ekle", "Başlangıç", "--yazan", "claude:sonnet",
    "--denetleyen", "codex:gpt-6.2-sol");
  await komut(proje, "ekle", "Devam", "--bagimli", "1");
  await assert.rejects(komut(proje, "tasi", "2", "denetim"), { code: 1, stderr: "T-1 must finish first\n" });
  await komut(proje, "tasi", "1", "bitti");
  await komut(proje, "tasi", "2", "denetim");
  await calistir(process.execPath, [panoKomutu, "bagla", "2", "yazan", "--proje", proje], {
    env: { ...process.env, HC_TERMINAL_ID: "t34" },
  });
  await komut(proje, "sor", "2", "Uygun mu?", "--secenek", "Evet", "--secenek", "Hayır");
  const bekleyen = coz((await komut(proje, "liste", "--json")).stdout);
  assert.deepEqual(bekleyen.gorevler[0].yazan, { arac: "claude", model: "sonnet" });
  assert.deepEqual(bekleyen.gorevler[0].denetleyen, { arac: "codex", model: "gpt-6.2-sol" });
  assert.equal(bekleyen.gorevler[1].yazanAjan, "t34");
  assert.deepEqual(bekleyen.gorevler[1].soru.secenekler, ["Evet", "Hayır"]);
  await komut(proje, "yanitla", "2");
  assert.match((await komut(proje, "liste")).stdout, /T-2 \[Review\] Devam/);
  await komut(proje, "sil", "2");
  assert.equal(coz((await komut(proje, "liste", "--json")).stdout).gorevler.length, 1);
});

test("devret, görülen kart değiştiyse kilit altında reddeder", async (t) => {
  const { proje } = await projeHazirla(t);
  await komut(proje, "ekle", "İş");
  const devret = (gorulen) => komut(proje, "islem", JSON.stringify({ ad: "devret", args: [1, null, "t5"], gorulen }));
  const gorulen = { yazanAjan: null, denetleyenAjan: null, asama: "plan" };
  for (const degisen of [{ yazanAjan: "t1" }, { denetleyenAjan: "t2" }, { asama: "denetim" }]) {
    await assert.rejects(devret({ ...gorulen, ...degisen }), { stderr: "The card changed, try again\n" });
  }
  await devret(gorulen);
  assert.equal(coz((await komut(proje, "liste", "--json")).stdout).gorevler[0].yazanAjan, "t5");
});

test("bırakma ile yazım arasında kart değişirse eski görülen bağ reddedilir", async (t) => {
  const { proje } = await projeHazirla(t);
  await komut(proje, "ekle", "İş");
  const gorulen = { yazanAjan: null, denetleyenAjan: null, asama: "plan" };
  await komut(proje, "tasi", "1", "yapiliyor");
  await assert.rejects(komut(proje, "islem", JSON.stringify({ ad: "devret", args: [1, null, "t5"], gorulen })),
    { stderr: "The card changed, try again\n" });
  assert.equal(coz((await komut(proje, "liste", "--json")).stdout).gorevler[0].yazanAjan, null);
});

test("sorunun açıklaması isteğe bağlıdır, boş olamaz, eski kayıt geçerlidir", () => {
  const pano = ekle(bosPano(), { ad: "İş" }, 1);
  assert.equal(coz(yaz(sor(pano, 1, "Devam mı?", [], 2, "t1", "Testler geçti."))).gorevler[0].soru.aciklama, "Testler geçti.");
  assert.equal("aciklama" in coz(yaz(sor(pano, 1, "Devam mı?", [], 2))).gorevler[0].soru, false);
  assert.throws(() => sor(pano, 1, "Devam mı?", [], 2, "t1", " "), { message: "Soru geçersiz" });
});
