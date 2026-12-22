import { execFile } from "node:child_process";
import { open, readdir, readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join, win32 } from "node:path";
import { promisify } from "node:util";
import { agyCoz, claudeCoz, codexCoz, kotaSonucu } from "../cekirdek/kota.js";

const komutCalistir = promisify(execFile);
const simdi = Date.now();

async function tarihDosyalari(klasor, derinlik = 0) {
  let girdiler;
  try {
    girdiler = await readdir(klasor, { withFileTypes: true });
  } catch (hata) {
    if (hata.code === "ENOENT") return [];
    throw hata;
  }

  const tarih = [/^\d{4}$/, /^\d{2}$/, /^\d{2}$/][derinlik];
  const dosyalar = [];
  for (const girdi of girdiler) {
    const yol = join(klasor, girdi.name);
    if (tarih && girdi.isDirectory() && tarih.test(girdi.name)) {
      dosyalar.push(...await tarihDosyalari(yol, derinlik + 1));
    } else if (!tarih && girdi.isFile() && girdi.name.endsWith(".jsonl")) {
      try {
        dosyalar.push({ yol, degisme: (await stat(yol)).mtimeMs });
      } catch (hata) {
        if (hata.code !== "ENOENT") throw hata;
      }
    }
  }
  return dosyalar.sort((a, b) => b.degisme - a.degisme || b.yol.localeCompare(a.yol)).slice(0, 20);
}

async function kotaSatiri(dosya, bas, son) {
  const satir = Buffer.allocUnsafe(son - bas);
  let okunan = 0;
  while (okunan < satir.length) {
    const { bytesRead } = await dosya.read(satir, okunan, satir.length - okunan, bas + okunan);
    if (!bytesRead) return null;
    okunan += bytesRead;
  }
  try {
    const olay = JSON.parse(satir.toString("utf8").trim());
    const rateLimits = olay?.payload?.rate_limits;
    if (rateLimits && typeof rateLimits === "object" && !Array.isArray(rateLimits)) {
      return codexCoz(rateLimits, Date.parse(olay.timestamp), simdi);
    }
  } catch {
    // Bir satır yazılırken okunmuş veya bozulmuş olabilir.
  }
  return null;
}

async function sondanKotaOku(yol) {
  const dosya = await open(yol, "r");
  try {
    const anahtar = Buffer.from('"rate_limits"');
    let konum = (await dosya.stat()).size;
    let satirSonu = konum;
    let aday = false;
    let sonraki = null;
    while (konum > 0) {
      const boyut = Math.min(konum, 64 * 1024);
      konum -= boyut;
      const blok = Buffer.allocUnsafe(boyut);
      const { bytesRead } = await dosya.read(blok, 0, boyut, konum);
      let son = bytesRead;
      while (son > 0) {
        const ayrac = blok.lastIndexOf(10, son - 1);
        const parca = blok.subarray(ayrac + 1, son);
        // Yalnızca kota anahtarı içeren satırı yeniden oku. Blok sınırında
        // bölünen bir anahtarı tanımak için sonraki parçanın başını sakla.
        aday ||= parca.includes(anahtar) || Boolean(sonraki &&
          Buffer.concat([parca.subarray(-(anahtar.length - 1)), sonraki]).includes(anahtar));
        const bas = konum + ayrac + 1;
        if (ayrac >= 0 || konum === 0) {
          if (aday) {
            const sonuc = await kotaSatiri(dosya, bas, satirSonu);
            if (sonuc?.durum === "tamam") return sonuc;
          }
          satirSonu = bas - 1;
          aday = false;
          sonraki = null;
        } else {
          sonraki = Buffer.from(parca.subarray(0, anahtar.length - 1));
        }
        son = ayrac;
      }
    }
    return null;
  } finally {
    await dosya.close();
  }
}

async function codexOku() {
  const klasor = join(process.env.CODEX_HOME || join(homedir(), ".codex"), "sessions");
  let okumaHatasi;
  for (const { yol } of await tarihDosyalari(klasor)) {
    try {
      const sonuc = await sondanKotaOku(yol);
      if (sonuc) return sonuc;
    } catch (hata) {
      if (hata.code !== "ENOENT") okumaHatasi = hata;
    }
  }
  if (okumaHatasi) throw okumaHatasi;
  return kotaSonucu("codex", "veri-yok");
}

async function agyOku() {
  const ayarlar = { timeout: 15_000, killSignal: "SIGKILL", windowsHide: true, shell: false };
  const argumanlar = ["usage", "--json"];
  const yok = () => kotaSonucu("agy", "veri-yok", "Antigravity komutu bulunamadı.");
  let sonuc;
  try {
    sonuc = await komutCalistir("agy", argumanlar, ayarlar);
  } catch (hata) {
    const windows = process.platform === "win32";
    if (hata.code !== "ENOENT" && !(windows && hata.code === "EINVAL")) throw hata;
    if (!windows) return yok();

    let yol;
    try {
      const { stdout } = await komutCalistir("where.exe", ["agy"], { ...ayarlar, timeout: 2000 });
      yol = stdout.split(/\r?\n/).map((satir) => satir.trim())
        .find((satir) => /\.exe$/i.test(satir) && win32.isAbsolute(satir));
    } catch {
      return yok();
    }
    if (!yol) return yok();
    try {
      sonuc = await komutCalistir(yol, argumanlar, ayarlar);
    } catch (hata) {
      if (hata.code === "ENOENT") return yok();
      throw hata;
    }
  }
  return agyCoz(JSON.parse(sonuc.stdout), simdi);
}

async function claudeOku() {
  let metin;
  // .kokpit: eski adla yazılmış kayıt, yenisi oluşana kadar okunur.
  for (const klasor of [".agent-paddock", ".kokpit"]) {
    try {
      metin = await readFile(join(homedir(), klasor, "claude-kota.json"), "utf8");
      break;
    } catch (hata) {
      if (hata.code !== "ENOENT") throw hata;
    }
  }
  if (metin === undefined) return kotaSonucu("claude", "veri-yok", "Claude Code'u bir kez açınca görünür.");
  return claudeCoz(JSON.parse(metin), simdi);
}

const kaynaklar = [
  ["claude", claudeOku, "Claude kota dosyası okunamadı. Claude Code'u yeniden açın."],
  ["codex", codexOku, "Codex oturumları okunamadı. Oturum klasörüne erişimi kontrol edin."],
  ["agy", agyOku, "Antigravity kotası okunamadı. agy usage --json komutunu kontrol edin."],
];
const araclar = await Promise.all(kaynaklar.map(async ([id, oku, mesaj]) => {
  try {
    return await oku();
  } catch {
    return kotaSonucu(id, "hata", mesaj);
  }
}));

process.stdout.write(JSON.stringify({ okundu: simdi, araclar }) + "\n");
