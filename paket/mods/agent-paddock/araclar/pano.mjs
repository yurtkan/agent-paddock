import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, utimesSync, writeFileSync } from "node:fs";
import { ayarlariCoz, ayarlariDogrula } from "../cekirdek/ayarlar.js";
import { oturumGecerli } from "../cekirdek/devam.js";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as bekle } from "node:timers/promises";
import {
  ayir, bagla, bosPano, coz, devret, duzenle, ekle, olcutIsaretle, sil, sor, tasi, yanitla, yanitlaSoru, yaz,
} from "../cekirdek/pano.js";

const kilitOneki = "pano.json.lock-";
const kilitSuresi = 30_000;
const klasorAdi = ".herdr";
const dosyaAdi = "pano.json";
const kodCozucu = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const beklemeAlani = new Int32Array(new SharedArrayBuffer(4));

const yardim = `Usage: node pano.mjs [--proje folder] <command>
  liste [--json]
  ekle "title" [--yazan claude:sonnet] [--denetleyen codex:gpt-6.2-sol] [--bagimli 1,2] [--json]
  tasi 3 denetim
  bagla 3 yazan [address]
  oturum 3 yazan <session-id>
  ayar-yaz '{"ayarlar":{},"onceki":null}'
  sor 3 "question" [--secenek "Yes"] [--secenek "No"] [--aciklama "why you ask"] [--onay]
  yanitla 3
  sil 3
  islem '{"ad":"tasi","args":[3,"denetim"]}'
  geri-al <digest>
  yardim`;

function dosyaIslemi(islem) {
  for (let deneme = 0; ; deneme++) {
    try {
      return islem();
    } catch (hata) {
      if (deneme === 4 || !["EPERM", "EBUSY", "EACCES"].includes(hata.code)) throw hata;
      Atomics.wait(beklemeAlani, 0, 0, 15 * (deneme + 1));
    }
  }
}

function varsa(islem) {
  try {
    return dosyaIslemi(islem);
  } catch (hata) {
    if (hata.code !== "ENOENT") throw hata;
    return null;
  }
}

function oku(yol) {
  return varsa(() => readFileSync(yol));
}

function panoMetni(yol) {
  const veri = oku(yol);
  if (veri === null) return null;
  try {
    return kodCozucu.decode(veri);
  } catch (hata) {
    if (hata.code !== "ERR_ENCODING_INVALID_ENCODED_DATA") throw hata;
    throw new Error("The board file contains invalid UTF-8");
  }
}

function kaldir(yol) {
  varsa(() => unlinkSync(yol));
}

function temizle(yollar, kaydedildi) {
  let ilkHata;
  for (const yol of yollar) {
    try {
      kaldir(yol);
    } catch (hata) {
      ilkHata ??= hata;
    }
  }
  if (ilkHata && !kaydedildi) throw ilkHata;
}

function kilitCoz(veri) {
  try {
    const kilit = JSON.parse(kodCozucu.decode(veri));
    if (Number.isSafeInteger(kilit?.zaman) && kilit.zaman > 0 &&
      (kilit.bilet === null || (Number.isSafeInteger(kilit.bilet) && kilit.bilet > 0))) {
      return kilit;
    }
  } catch {
    // Eksik veya bozuk kilitler dosyanın değiştirilme zamanına göre devralınır.
  }
  return null;
}

function kilitleriOku(klasor) {
  const kilitler = [];
  for (const ad of dosyaIslemi(() => readdirSync(klasor))) {
    if (!ad.startsWith(kilitOneki)) continue;
    const yol = join(klasor, ad);
    const veri = oku(yol);
    if (veri === null) continue;

    const kilit = kilitCoz(veri);
    const zaman = kilit?.zaman ?? varsa(() => statSync(yol))?.mtimeMs;
    if (zaman === undefined) continue;
    if (Date.now() - zaman >= kilitSuresi) {
      if (oku(yol)?.equals(veri)) kaldir(yol);
    } else {
      kilitler.push({ bilet: kilit?.bilet ?? null, ad });
    }
  }
  return kilitler;
}

async function kilitle(klasor, ad, gecici, islem) {
  const yol = join(klasor, ad);
  const zaman = Date.now();
  const yayinla = (bilet) => {
    writeFileSync(gecici, JSON.stringify({ bilet, zaman }), { flag: "wx" });
    dosyaIslemi(() => renameSync(gecici, yol));
  };

  let kaydedilen = false;
  try {
    // Her süreç kendi dosyasına yazar. Bilet seçen süreçler bitene kadar
    // beklemek, aynı anda seçilen eşit biletleri dosya adıyla sıralamayı sağlar.
    yayinla(null);
    const bilet = kilitleriOku(klasor).reduce((enBuyuk, kilit) =>
      Math.max(enBuyuk, kilit.bilet ?? 0), 0) + 1;
    if (Date.now() - zaman >= kilitSuresi) return false;
    yayinla(bilet);

    while (Date.now() - zaman < kilitSuresi) {
      const kilitler = kilitleriOku(klasor);
      if (!kilitler.some((kilit) => kilit.ad === ad)) return false;
      const onceki = kilitler.some((kilit) => kilit.ad !== ad &&
        (kilit.bilet === null || kilit.bilet < bilet ||
          (kilit.bilet === bilet && kilit.ad < ad)));
      if (!onceki) {
        kaydedilen = islem(() => Date.now() - zaman < kilitSuresi && oku(yol) !== null);
        return kaydedilen;
      }
      await bekle(15);
    }
    return false;
  } finally {
    temizle([yol, gecici], kaydedilen);
  }
}

// sonra(sonuc): pano yazıldıktan sonra, aynı kilit altında çalışır; hata vermemelidir.
function panoyuDegistir(klasor, yol, islem, sonra) {
  return atomikDegistir(klasor, yol, panoMetni, yaz, (metin) => metin === null ? bosPano() : coz(metin), islem, sonra);
}

async function atomikDegistir(klasor, yol, metniOku, kodla, kodCoz, islem, sonra) {
  mkdirSync(klasor, { recursive: true });
  for (;;) {
    const kimlik = randomUUID();
    const geciciKilit = join(klasor, `.pano-kilit-${kimlik}.tmp`);
    const geciciPano = join(klasor, `.pano-${kimlik}.tmp`);
    const kaydedilen = await kilitle(klasor, kilitOneki + kimlik, geciciKilit, (kilitGecerli) => {
      let yazildi = false;
      try {
        while (kilitGecerli()) {
          const metin = metniOku(yol);
          const pano = kodCoz(metin);
          let sonuc;
          try {
            sonuc = islem(pano, Date.now(), metin);
          } catch (hata) {
            if (metniOku(yol) !== metin) continue;
            throw hata;
          }
          writeFileSync(geciciPano, kodla(sonuc));
          yazildi = dosyaIslemi(() => {
            if (!kilitGecerli() || metniOku(yol) !== metin) return false;
            renameSync(geciciPano, yol);
            return true;
          });
          if (yazildi) {
            sonra?.(sonuc);
            return sonuc;
          }
        }
        return false;
      } finally {
        temizle([geciciPano], yazildi);
      }
    });
    if (kaydedilen) return kaydedilen;
  }
}

// Uygulamanın "islem" ile çağırabildikleri. Başka hiçbir ad çalışmaz.
const ISLEMLER = { ekle, tasi, duzenle, sil, bagla, ayir, devret, olcutIsaretle, yanitlaSoru };
const GERI_SINIRI = 20;

const ozetle = (metin) => createHash("sha256").update(metin).digest("hex");
// Eski adla (.kokpit) kalan geri alma kayıtları ilk kullanımda taşınır.
function geriKlasoru() {
  const yeni = join(homedir(), ".agent-paddock", "geri");
  const eski = join(homedir(), ".kokpit", "geri");
  try {
    if (!statSync(yeni, { throwIfNoEntry: false }) && statSync(eski, { throwIfNoEntry: false })) {
      mkdirSync(join(homedir(), ".agent-paddock"), { recursive: true });
      renameSync(eski, yeni);
    }
  } catch {
    // Taşınamazsa eski kayıtlar yerinde kalır.
  }
  return yeni;
}
const geriYolu = (kimlik) => join(geriKlasoru(), `${kimlik}.json`);
const icerikOzeti = (metin) => ozetle(JSON.stringify(coz(metin)));

function geriYaz(dosya, kayit) {
  const gecici = `${dosya}.tmp`;
  writeFileSync(gecici, JSON.stringify(kayit));
  dosyaIslemi(() => renameSync(gecici, dosya));
}

/** Bu panonun geri alma kayıtları, yeniden eskiye. Okunamayan kayıt atlanır. */
function geriKayitlari(yol) {
  const klasor = geriKlasoru();
  return readdirSync(klasor).filter((ad) => ad.endsWith(".json")).flatMap((ad) => {
    const dosya = join(klasor, ad);
    try {
      const kayit = JSON.parse(readFileSync(dosya, "utf8"));
      return kayit.yol === yol ? [{ dosya, kayit, zaman: statSync(dosya).mtimeMs }] : [];
    } catch {
      return [];
    }
  }).sort((a, b) => b.zaman - a.zaman);
}

/** Pano yazıldıktan sonra çağrılır. Kayıt yazılamazsa kimlik dönmez: pano işlemi yine başarılıdır. */
function geriSakla(kayit) {
  const kimlik = randomUUID();
  try {
    mkdirSync(geriKlasoru(), { recursive: true });
    geriYaz(geriYolu(kimlik), kayit);
  } catch {
    return undefined;
  }
  try {
    for (const { dosya } of geriKayitlari(kayit.yol).slice(GERI_SINIRI)) kaldir(dosya);
  } catch {
    // Budama sonraki yazımda yeniden denenir.
  }
  return kimlik;
}

async function islemUygula(klasor, yol, json) {
  let istek;
  try {
    istek = JSON.parse(json);
  } catch {
    throw new Error("The operation must be JSON");
  }
  if (!Object.hasOwn(ISLEMLER, istek?.ad) || !Array.isArray(istek.args)) throw new Error("This operation is not allowed");
  const uygula = (pano, simdi) => {
    // Kullanıcının gördüğü kart (yazan, denetleyen, aşama) kilit altında doğrulanır.
    if (istek.ad === "devret" && istek.gorulen) {
      const gorev = pano.gorevler.find((g) => g.no === istek.args[0]);
      if (["yazanAjan", "denetleyenAjan", "asama"].some((alan) => gorev?.[alan] !== istek.gorulen[alan])) {
        throw new Error("The card changed, try again");
      }
    }
    // sil zaman almaz.
    return istek.ad === "sil" ? sil(pano, ...istek.args) : ISLEMLER[istek.ad](pano, ...istek.args, simdi);
  };
  // Geçersiz istek .herdr klasörü açmasın.
  if (panoMetni(yol) === null) uygula(bosPano(), Date.now());

  let ozet;
  let onceki;
  let kimlik;
  const sonuc = await panoyuDegistir(klasor, yol, (pano, simdi, metin) => {
    const yeni = uygula(pano, simdi);
    const yeniMetin = yaz(yeni);
    ozet = icerikOzeti(yeniMetin);
    // Gönderilmiş yanıt geri alınamaz: kaydı tutulmaz.
    onceki = yeniMetin === metin || istek.ad === "yanitlaSoru" ? undefined : metin ?? yaz(bosPano());
    return yeni;
  }, () => {
    if (onceki !== undefined) kimlik = geriSakla({ yol, ozet, onceki });
  });
  return { ozet, kimlik, ...(istek.ad === "ekle" ? { no: sonuc.sonNo } : {}) };
}

/** Pano hâlâ kaydın sonuç halindeyse önceki metni geri yükler; sonNo düşmez. */
async function geriAl(klasor, yol, kimlik) {
  if (!/^[0-9a-f-]{36}$/.test(kimlik)) throw new Error("Invalid undo ID");
  const kaydiOku = () => {
    const saklanan = panoMetni(geriYolu(kimlik));
    if (saklanan === null) throw new Error("This step can no longer be undone");
    const kayit = JSON.parse(saklanan);
    if (kayit.yol !== yol) throw new Error("The undo record belongs to another board");
    return kayit;
  };
  // Geçersiz istek .herdr klasörü açmasın.
  kaydiOku();
  let kayit;
  let ozet;
  await panoyuDegistir(klasor, yol, (pano, simdi, metin) => {
    // Kilit altında yeniden okunur: beklerken budanmış ya da özeti güncellenmiş olabilir.
    kayit = kaydiOku();
    if (metin === null || icerikOzeti(metin) !== kayit.ozet) throw new Error("The board changed in the meantime");
    const eski = coz(kayit.onceki);
    const sonuc = { ...eski, sonNo: Math.max(eski.sonNo, pano.sonNo) };
    ozet = icerikOzeti(yaz(sonuc));
    return sonuc;
  }, () => {
    // Pano geri yüklendi: bundan sonrası başarısız olsa da komut başarılıdır.
    try {
      // Önceki adımın beklediği özet yükselen sonNo'ya göre güncellenir; budama sırası korunur.
      const oncekiOzet = icerikOzeti(kayit.onceki);
      for (const k of geriKayitlari(yol)) {
        if (k.dosya === geriYolu(kimlik) || k.kayit.ozet !== oncekiOzet) continue;
        geriYaz(k.dosya, { ...k.kayit, ozet });
        utimesSync(k.dosya, new Date(k.zaman), new Date(k.zaman));
      }
    } catch {
      // Güncellenemeyen adım "The board changed in the meantime" ile reddedilir.
    }
    try {
      kaldir(geriYolu(kimlik));
    } catch {
      // Kalan kayıt panoyla eşleşmez; budanır.
    }
  });
  return { ozet };
}

function ayristir(argumanlar) {
  const konumlar = [];
  const secimler = new Map();
  for (let i = 0; i < argumanlar.length; i++) {
    const arguman = argumanlar[i];
    if (!arguman.startsWith("--")) {
      konumlar.push(arguman);
      continue;
    }
    if (arguman === "--json" || arguman === "--onay") {
      if (secimler.has(arguman)) throw new Error(`${arguman} can be used only once`);
      secimler.set(arguman, true);
      continue;
    }
    if (!["--proje", "--yazan", "--denetleyen", "--bagimli", "--secenek", "--aciklama"].includes(arguman)) {
      throw new Error(`Unknown option: ${arguman}`);
    }
    const deger = argumanlar[++i];
    if (deger === undefined || deger.startsWith("--")) throw new Error(`${arguman} needs a value`);
    if (arguman === "--secenek") {
      secimler.set(arguman, [...(secimler.get(arguman) ?? []), deger]);
    } else {
      if (secimler.has(arguman)) throw new Error(`${arguman} can be used only once`);
      secimler.set(arguman, deger);
    }
  }
  return { konumlar, secimler };
}

function numara(metin) {
  if (!/^[1-9][0-9]*$/.test(metin) || !Number.isSafeInteger(Number(metin))) {
    throw new Error("Invalid task number");
  }
  return Number(metin);
}

function aracSecimi(deger) {
  if (deger === undefined) return null;
  const eslesme = /^(claude|codex|agy):(.+)$/.exec(deger);
  if (!eslesme) throw new Error("Write the agent choice as tool:model");
  return { arac: eslesme[1], model: eslesme[2] };
}

function projeKoku(proje) {
  if (proje !== undefined) {
    if (!proje.trim()) throw new Error("The project folder cannot be empty");
    return resolve(proje);
  }
  const git = spawnSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8", windowsHide: true });
  return git.status === 0 && git.stdout.trim() ? git.stdout.trim() : process.cwd();
}

async function ayarYaz(klasor, istekMetni) {
  const { ayarlar, onceki } = JSON.parse(istekMetni);
  const temiz = ayarlariDogrula(ayarlar);
  if (onceki !== null && typeof onceki !== "string") throw new Error("The previous settings text is required");
  const yol = join(klasor, "ayarlar.json");
  const bagDenetle = (hedef) => {
    if (varsa(() => lstatSync(hedef))?.isSymbolicLink()) throw new Error("Project settings cannot use symbolic links");
  };
  bagDenetle(klasor);
  const metniOku = (hedef) => {
    bagDenetle(klasor);
    bagDenetle(hedef);
    const veri = oku(hedef);
    return veri === null ? null : kodCozucu.decode(veri);
  };
  await atomikDegistir(klasor, yol, metniOku, yaz, ayarlariCoz, (_ayarlar, _simdi, metin) => {
    if (metin !== onceki) throw new Error("The settings changed. Reopen the window.");
    return temiz;
  });
}

function oturumKaydet(pano, no, rol, kimlik, simdi) {
  if (!["yazan", "denetleyen"].includes(rol) || !oturumGecerli(kimlik)) throw new Error("Invalid agent role or session ID");
  const gorev = pano.gorevler.find((g) => g.no === no);
  const adres = process.env.HC_TERMINAL_ID;
  if (!adres || gorev?.[`${rol}Ajan`] !== adres || !gorev[rol]) throw new Error("Only the agent linked to the task can save its session");
  return { ...pano, gorevler: pano.gorevler.map((g) => g === gorev
    ? { ...g, degisme: simdi, [`${rol}Oturum`]: { adres, arac: g[rol].arac, kimlik } } : g) };
}

async function calistir(argumanlar) {
  const { konumlar: [komut = "yardim", ...degerler], secimler } = ayristir(argumanlar);
  const bicimler = new Map([
    ["yardim", [0, 0]],
    ["islem", [1, 1]],
    ["geri-al", [1, 1]],
    ["ayar-yaz", [1, 1]],
    ["oturum", [3, 3]],
    ["liste", [0, 0, "--json"]],
    ["ekle", [1, 1, "--yazan", "--denetleyen", "--bagimli", "--json"]],
    ["tasi", [2, 2]],
    ["bagla", [2, 3]],
    ["sor", [2, 2, "--secenek", "--aciklama", "--onay"]],
    ["yanitla", [1, 1]],
    ["sil", [1, 1]],
  ]);
  if (!bicimler.has(komut)) throw new Error(`Unknown command: ${komut}`);
  const [enAz, enCok, ...izinler] = bicimler.get(komut);
  if (degerler.length < enAz || degerler.length > enCok) {
    throw new Error(`Wrong number of arguments for ${komut}. Run the yardim command for usage`);
  }
  for (const secim of secimler.keys()) {
    if (secim !== "--proje" && !izinler.includes(secim)) throw new Error(`Invalid option for ${komut}: ${secim}`);
  }
  if (komut === "yardim") {
    console.log(yardim);
    return;
  }

  const klasor = join(projeKoku(secimler.get("--proje")), klasorAdi);
  const yol = join(klasor, dosyaAdi);
  if (["islem", "geri-al", "ayar-yaz"].includes(komut)) {
    const proje = projeKoku(secimler.get("--proje"));
    // Silinmiş proje klasörü yeniden oluşturulmaz.
    if (!statSync(proje, { throwIfNoEntry: false })?.isDirectory()) throw new Error("Project folder not found");
    if (komut === "ayar-yaz") return ayarYaz(klasor, degerler[0]);
    const sonuc = komut === "islem"
      ? await islemUygula(klasor, yol, degerler[0])
      : await geriAl(klasor, yol, degerler[0]);
    console.log(JSON.stringify(sonuc));
    return;
  }
  if (komut === "liste") {
    const metin = panoMetni(yol);
    const pano = metin === null ? bosPano() : coz(metin);
    if (secimler.has("--json")) {
      process.stdout.write(yaz(pano));
    } else if (pano.gorevler.length === 0) {
      console.log("No tasks on the board");
    } else {
      const asamalar = { plan: "Plan", yapiliyor: "In progress", denetim: "Review",
        bekliyor: "Waiting for you", bitti: "Done" };
      for (const gorev of pano.gorevler) {
        console.log(`T-${gorev.no} [${asamalar[gorev.asama]}] ${gorev.ad.replace(/\s+/g, " ")}`);
      }
    }
    return;
  }

  const [ilk, ikinci, ucuncu] = degerler;
  if (komut === "ekle") {
    const bagimli = secimler.get("--bagimli");
    const alanlar = {
      ad: ilk,
      yazan: aracSecimi(secimler.get("--yazan")),
      denetleyen: aracSecimi(secimler.get("--denetleyen")),
      bagimli: bagimli === undefined ? [] : bagimli.split(",").map(numara),
    };
    const pano = await panoyuDegistir(klasor, yol, (pano, simdi) => ekle(pano, alanlar, simdi));
    const gorev = pano.gorevler.at(-1);
    process.stdout.write(secimler.has("--json") ? yaz(gorev) : `T-${gorev.no}\n`);
    return;
  }

  const no = numara(ilk);
  const islemler = {
    tasi: (pano, simdi) => tasi(pano, no, ikinci, simdi),
    bagla: (pano, simdi) => bagla(pano, no, ikinci, ucuncu ?? process.env.HC_TERMINAL_ID, simdi),
    oturum: (pano, simdi) => oturumKaydet(pano, no, ikinci, ucuncu, simdi),
    sor: (pano, simdi) => sor(pano, no, ikinci, secimler.get("--secenek") ?? [], simdi, process.env.HC_TERMINAL_ID || null,
      secimler.get("--aciklama"), secimler.has("--onay")),
    yanitla: (pano, simdi) => yanitla(pano, no, simdi),
    sil: (pano) => sil(pano, no),
  };
  await panoyuDegistir(klasor, yol, islemler[komut]);
}

try {
  await calistir(process.argv.slice(2));
} catch (hata) {
  const ileti = hata.code ? `Board operation failed (${hata.code})` : hata.message;
  console.error(ileti.replace(/[\r\n\u2028\u2029]+/g, " "));
  process.exitCode = 1;
}
