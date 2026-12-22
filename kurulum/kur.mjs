import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import * as fs from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renkGecerli, TEMALAR, temaDuzeni, ZEMINLER } from "../paket/mods/agent-paddock/cekirdek/temalar.js";

const depo = fileURLToPath(new URL("../", import.meta.url));
const modKoku = "mods/agent-paddock/";
const duzen = "layouts/agent-paddock.json";
const durumBetigi = modKoku + "araclar/claude-durum.mjs";
const tusAdi = "keys.json";
const kayitAdi = ".agent-paddock-kurulum.json";
const yedekDeseni = /^\.agent-paddock-yedekler\/\d{8}T\d{9}Z-[a-f\d-]{36}\//;
const json = (deger) => Buffer.from(JSON.stringify(deger, null, 2) + "\n");
const ozet = (veri) => createHash("sha256").update(veri).digest("hex");

const DUZEN_TURLERI = new Set(["row", "column", "stack", "block"]);
const boyutGecerli = (size) => nesne(size) && Object.keys(size).length === 1 && (
  (Number.isFinite(size.px) && size.px >= 0) || (Number.isFinite(size.weight) && size.weight > 0)
);

// Yalnızca Herdr'ın düzen ağacına yazdığı tıklama durumu ve bilinen bölme varsayılanı.
function duzenIskeleti(dugum, ustTur = null) {
  if (!nesne(dugum) || !DUZEN_TURLERI.has(dugum.type)) return dugum;
  const kopya = { ...dugum };
  if (Array.isArray(dugum.children) && dugum.type !== "block") {
    kopya.children = dugum.children.map((c) => duzenIskeleti(c, dugum.type));
    if (dugum.type === "stack" && typeof dugum.active === "string" &&
        dugum.children.some((c) => c?.id === dugum.active)) delete kopya.active;
  }
  if (ustTur !== null && typeof dugum.hidden === "boolean") delete kopya.hidden;
  if ((ustTur === "row" || ustTur === "column") && boyutGecerli(dugum.size)) delete kopya.size;
  const icerik = dugum.content;
  if (dugum.type === "block" && nesne(icerik) && (Object.hasOwn(icerik, "tab") || Object.hasOwn(icerik, "agent")) &&
      nesne(icerik.pane) && icerik.pane.lone === false) {
    const { lone, ...pane } = icerik.pane;
    kopya.content = { ...icerik, pane };
  }
  return kopya;
}

function duzenEslesir(mevcut, temel) {
  // Rust f32'den JSON'a yazılan tam karşılık. Ondalık basamak yuvarlamak yakın kullanıcı değerlerini de ezer.
  if (Number.isFinite(temel.terminal_line_height) && mevcut.terminal_line_height === Math.fround(temel.terminal_line_height)) {
    mevcut.terminal_line_height = temel.terminal_line_height;
  }
  if (isDeepStrictEqual(mevcut, duzenIskeleti(temel))) return true;

  const renk = mevcut.colors?.accent;
  const vurgular = renkGecerli(renk) ? [null, renk] : [null];
  for (const { id: tema } of TEMALAR) {
    for (const [zemin] of ZEMINLER) {
      for (const vurgu of vurgular) {
        if (isDeepStrictEqual(mevcut, duzenIskeleti(temaDuzeni(temel, { tema, zemin, vurgu })))) return true;
      }
    }
  }
  return false;
}

function bizimDosya(ad, dosya, eski, paketDuzeni) {
  if (!eski) return false;
  if (ozet(dosya.veri) === eski.ozet) return true;
  if (ad !== duzen) return false;
  try {
    // Eski kaydın gevşek "yalin" özeti sahiplik kanıtı değildir. Ancak bugün eldeki paket eski
    // özete uyuyorsa ya da kayıtta eski paketin kendisi varsa tema sonucu yeniden üretilebilir.
    const paket = typeof eski.paketDuzeni === "string" ? { veri: Buffer.from(eski.paketDuzeni) } : paketDuzeni();
    return Boolean(paket && ozet(paket.veri) === eski.ozet &&
      duzenEslesir(duzenIskeleti(nesneOku(dosya)), nesneOku(paket)));
  } catch {
    return false;
  }
}

function evYolu(env, platform) {
  return (platform === "win32" ? env.USERPROFILE || env.HOME : env.HOME) || homedir();
}

export function yollar(env = process.env, platform = process.platform) {
  const yol = platform === "win32" ? path.win32 : path.posix;
  const ev = evYolu(env, platform);
  return {
    app: yol.resolve(env.HERDR_APP_HOME || yol.join(env.XDG_CONFIG_HOME || yol.join(ev, ".config"), "herdr-app")),
    claude: yol.resolve(ev, ".claude", "settings.json"),
  };
}

function bilgi(yol) {
  try {
    const sonuc = fs.lstatSync(yol);
    if (sonuc.isSymbolicLink()) throw new Error(`Symbolic links are not allowed: ${yol}`);
    return sonuc;
  } catch (hata) {
    if (hata.code !== "ENOENT") throw hata;
    return null;
  }
}

function ebeveynleriDogrula(yol) {
  const ust = path.dirname(yol);
  if (ust === yol) return;
  ebeveynleriDogrula(ust);
  const sonuc = bilgi(ust);
  if (sonuc && !sonuc.isDirectory()) throw new Error(`Expected a folder: ${ust}`);
}

function oku(yol) {
  ebeveynleriDogrula(yol);
  const sonuc = bilgi(yol);
  if (!sonuc) return null;
  if (!sonuc.isFile()) throw new Error(`Expected a file: ${yol}`);
  return { veri: fs.readFileSync(yol), kip: sonuc.mode & 0o777 };
}

function yaz(yol, yeni, { app } = {}) {
  ebeveynleriDogrula(yol);
  bilgi(yol);
  if (!yeni) {
    fs.unlinkSync(yol);
    return;
  }
  fs.mkdirSync(path.dirname(yol), { recursive: true, mode: 0o700 });
  const gecici = path.join(path.dirname(yol), ".agent-paddock-" + randomUUID() + ".tmp");
  try {
    const fd = fs.openSync(gecici, "wx", yeni.kip);
    try {
      fs.writeFileSync(fd, yeni.veri);
      // Paket kopyaları tekrar üretilebilir. Ayarları, yedekleri ve işlem kayıtlarını diske eşitle.
      if (!app || !paketYolu(path.relative(app, yol).split(path.sep).join("/"))) fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    if (process.platform !== "win32") fs.chmodSync(gecici, yeni.kip);
    fs.renameSync(gecici, yol);
  } finally {
    fs.rmSync(gecici, { force: true });
  }
}

function nesneOku(dosya) {
  const nesne = JSON.parse(dosya.veri.toString("utf8").replace(/^\uFEFF/, ""));
  if (!nesne || Array.isArray(nesne) || typeof nesne !== "object") throw new SyntaxError("Expected a JSON object.");
  return nesne;
}

function paketDosyalari(klasor, onEk) {
  ebeveynleriDogrula(klasor);
  if (!bilgi(klasor)?.isDirectory()) throw new Error(`Package folder not found: ${klasor}`);
  const dosyalar = [];
  for (const ad of fs.readdirSync(klasor).sort()) {
    if (ad.startsWith(".")) continue;
    const kaynak = path.join(klasor, ad);
    const goreli = onEk + ad;
    if (bilgi(kaynak).isDirectory()) dosyalar.push(...paketDosyalari(kaynak, goreli + "/"));
    else dosyalar.push([goreli, { ...oku(kaynak), kip: 0o644 }]);
  }
  return dosyalar;
}

function paketYolu(ad) {
  return ad === duzen || (ad.startsWith(modKoku) && ad.slice(modKoku.length).split("/")
    .every((parca) => /^[\p{L}\p{N}_-][\p{L}\p{N}_.-]*$/u.test(parca)));
}

function kayitOku(dosya) {
  if (!dosya) return { surum: 1, dosyalar: {}, oncekiDuzen: null, claude: null };
  const kayit = nesneOku(dosya);
  if (kayit.surum !== 1 || !kayit.dosyalar || Array.isArray(kayit.dosyalar) ||
      typeof kayit.dosyalar !== "object" ||
      (kayit.oncekiDuzen !== null && typeof kayit.oncekiDuzen !== "string") ||
      (kayit.claude !== null && (
        !kayit.claude || kayit.claude.kurulan?.type !== "command" ||
        typeof kayit.claude.kurulan.command !== "string" || typeof kayit.claude.yol !== "string"
      ))) {
    throw new Error("Invalid Agent Paddock install record.");
  }
  for (const [ad, bilgi] of Object.entries(kayit.dosyalar)) {
    if (!paketYolu(ad) || !/^[a-f\d]{64}$/.test(bilgi?.ozet) ||
        (bilgi.yedek !== null && (typeof bilgi.yedek !== "string" ||
          !yedekDeseni.test(bilgi.yedek) || bilgi.yedek.replace(yedekDeseni, "") !== ad))) {
      throw new Error(`Invalid file in the Agent Paddock install record: ${ad}`);
    }
  }
  if (kayit.tuslar !== undefined && (
    !nesne(kayit.tuslar) || !Array.isArray(kayit.tuslar.eklenen) ||
    !Array.isArray(kayit.tuslar.yeniBolumler) ||
    !kayit.tuslar.yeniBolumler.every((bolum) => /^(layout|mod):agent-paddock$/.test(bolum)) ||
    !kayit.tuslar.eklenen.every((girdi) => /^(layout|mod):agent-paddock$/.test(girdi?.bolum) &&
      typeof girdi.tus === "string" && Object.hasOwn(girdi, "deger"))
  )) throw new Error("Invalid Agent Paddock keybinding record.");
  return kayit;
}

function pathAdaylari(ad, env, yol) {
  return (env.PATH || "").split(yol.delimiter).filter(Boolean)
    .map((klasor) => yol.resolve(klasor.replace(/^"|"$/g, ""), ad));
}

function calistirilabilir(adaylar) {
  for (const yol of adaylar) {
    try {
      if (!fs.statSync(yol).isFile()) continue;
      fs.accessSync(yol, fs.constants.X_OK);
      return yol;
    } catch {
      // Bir sonraki konuma bak.
    }
  }
  return null;
}

export function herdrAdaylari(env, platform) {
  const yol = platform === "win32" ? path.win32 : path.posix;
  const ev = evYolu(env, platform);
  const ad = platform === "win32" ? "herdr-app.exe" : "herdr-app";
  const adaylar = [...pathAdaylari(ad, env, yol), yol.join(ev, ".local", "bin", ad)];
  if (platform === "darwin") {
    const uygulama = "Herdr.app/Contents/MacOS/Herdr";
    adaylar.push(yol.join("/Applications", uygulama), yol.join(ev, "Applications", uygulama));
  } else if (platform === "win32" && env.LOCALAPPDATA) {
    adaylar.push(yol.join(env.LOCALAPPDATA, "Programs", "herdr-app", ad));
  }
  return adaylar;
}

function herdrKomutlari(program, app) {
  const calistir = (...args) => spawnSync(program, args, {
    env: { ...process.env, HERDR_APP_HOME: app },
    encoding: "utf8", timeout: 2500, windowsHide: true,
  });
  return {
    program,
    duzenOku() {
      if (!program) return null;
      const sonuc = calistir("status");
      if (sonuc.status !== 0) return null;
      try {
        const { layout } = JSON.parse(sonuc.stdout);
        if (typeof layout === "string") return layout;
        return typeof layout?.name === "string" ? layout.name : null;
      } catch {
        return null;
      }
    },
    sec(ad) {
      const sonuc = calistir("do", "layout.switch", "--name", ad);
      if (sonuc.status !== 0) throw new Error(`Herdr could not select the layout: ${ad}`);
    },
  };
}

function tirnak(yol) {
  return "'" + yol.replaceAll("'", "'\\''") + "'";
}

export function claudeNode(env = process.env) {
  const node = calistirilabilir(pathAdaylari(process.platform === "win32" ? "node.exe" : "node", env, path));
  if (!node) return "node";
  const gecici = /^(?:v?\d+\.\d+(?:\.\d+)?(?:[-+].*)?|node@\d+|(?:.*_)?fnm_multishells)$/i;
  if (path.dirname(node).split(path.sep).some((parca) => gecici.test(parca))) return "node";
  for (const kok of [env.FNM_MULTISHELL_PATH, env.XDG_RUNTIME_DIR]) {
    if (!kok || !path.isAbsolute(kok)) continue;
    const goreli = path.relative(kok, node);
    if (!path.isAbsolute(goreli) && goreli.split(path.sep)[0] !== "..") return "node";
  }
  return node;
}

function claudeKomutu(betik) {
  const node = claudeNode();
  if (process.platform !== "win32") return `${node === "node" ? node : tirnak(node)} ${tirnak(betik)}`;
  const dosya = betik.replaceAll("\\", "/");
  if (node === "node" && !dosya.includes("'")) return `node '${dosya}'`;

  const psDosya = dosya.replaceAll("'", "''");
  const psNode = node.replaceAll("'", "''");
  const komut = `[Console]::InputEncoding = [Text.Encoding]::UTF8; $OutputEncoding = [Text.Encoding]::UTF8; [Console]::In.ReadToEnd() | & '${psNode}' '${psDosya}'`;
  return "powershell.exe -NoProfile -EncodedCommand " + Buffer.from(komut, "utf16le").toString("base64");
}

function eskiClaudeSatiri(satir) {
  if (satir?.type !== "command") return false;
  const node = claudeNode();
  const yorumlayicilar = ["node", tirnak(node), tirnak(process.execPath), `"${process.execPath}"`];
  for (const ad of ["paket/" + durumBetigi, "araclar/claude-durum.mjs"]) {
    const yol = path.join(depo, ad);
    for (const bicim of new Set([yol, yol.replaceAll("\\", "/")])) {
      if ([bicim, tirnak(bicim), `"${bicim}"`].some((arg) =>
        yorumlayicilar.some((node) => satir.command === `${node} ${arg}`))) return true;
    }
  }
  return false;
}

function claudePlanla({ kaldir, kota, kayit, konum, planla, yedekle, yazdir }) {
  if (!kota && !kayit.claude) return;
  const ayarYolu = kayit.claude?.yol ?? konum.claude;
  let dosya;
  let ayarlar;
  try {
    if (ayarYolu !== konum.claude) throw new Error("The previous user environment is required.");
    dosya = oku(ayarYolu);
    ayarlar = dosya ? nesneOku(dosya) : {};
  } catch (hata) {
    const neden = hata instanceof SyntaxError ? "contain invalid JSON" : "could not be read";
    yazdir(`Claude settings ${neden}. File kept: ${ayarYolu}`);
    if (kaldir) {
      const komut = kayit.claude.kurulan.command;
      const onceki = kayit.claude.onceki?.command;
      yazdir(`Open the Claude settings yourself and, if statusLine.command still has this value, ${onceki ? "restore the previous command" : "remove the command field"}: ${komut}`);
      if (onceki) yazdir(`Previous Claude command: ${onceki}`);
      yazdir("Then run uninstall again. The Claude script and install record are kept for now.");
      return true;
    }
    return;
  }
  const mevcut = ayarlar.statusLine;
  const bizim = kayit.claude && mevcut?.command === kayit.claude.kurulan.command;
  if (kaldir) {
    if (!bizim) {
      if (Object.hasOwn(ayarlar, "statusLine")) yazdir("Claude statusLine was changed, kept.");
      return;
    }
    if (kayit.claude.onceki) {
      ayarlar.statusLine = { ...mevcut, command: kayit.claude.onceki.command };
    } else {
      const { command, ...kalan } = mevcut;
      if (kalan.type === kayit.claude.kurulan.type) delete kalan.type;
      if (Object.keys(kalan).length) ayarlar.statusLine = kalan;
      else delete ayarlar.statusLine;
    }
  } else {
    if (!kota && !bizim) return;
    if (Object.hasOwn(ayarlar, "statusLine") && !bizim && !eskiClaudeSatiri(mevcut)) {
      yazdir("Claude statusLine is already set, kept.");
      return;
    }
    const kurulan = {
      ...(bizim || eskiClaudeSatiri(mevcut) ? mevcut : {}),
      type: "command",
      command: claudeKomutu(path.join(konum.app, durumBetigi)),
    };
    if (bizim && isDeepStrictEqual(mevcut, kurulan)) return;
    ayarlar.statusLine = kurulan;
    kayit.claude = {
      yol: konum.claude, kurulan,
      onceki: bizim ? kayit.claude.onceki : mevcut,
      dosyaVardi: bizim ? kayit.claude.dosyaVardi : Boolean(dosya),
    };
  }
  if (dosya) yedekle("claude/settings.json", dosya, true);
  const sil = kaldir && !kayit.claude.dosyaVardi && Object.keys(ayarlar).length === 0;
  planla(konum.claude, dosya, sil ? null : { veri: json(ayarlar), kip: dosya?.kip ?? 0o600 },
    kaldir ? "Will restore Claude statusLine" : "Will set Claude statusLine");
}

function nesne(deger) {
  return deger && typeof deger === "object" && !Array.isArray(deger);
}

function tusPlanla({ kaldir, kayit, konum, paketTuslari, planla, yedekle, yazdir }) {
  if (!paketTuslari && !kayit.tuslar) return;
  const yol = path.join(konum.app, tusAdi);
  let dosya;
  let tuslar;
  try {
    dosya = oku(yol);
    if (dosya) tuslar = nesneOku(dosya);
  } catch {
    yazdir(`Could not read the keybindings. Fix the file and run the command again: ${yol}`);
    return;
  }
  if (!dosya) {
    delete kayit.tuslar;
    if (!kaldir) yazdir("Open Herdr once and run setup again. There is no search shortcut for now.");
    return;
  }

  const onceki = kayit.tuslar;
  const eklenen = [];
  const yeniBolumler = new Set(onceki?.yeniBolumler);
  for (const girdi of onceki?.eklenen ?? []) {
    const { bolum, tus, deger } = girdi;
    if (!Object.hasOwn(tuslar, bolum) || !nesne(tuslar[bolum]) ||
        !Object.hasOwn(tuslar[bolum], tus) || !isDeepStrictEqual(tuslar[bolum][tus], deger)) continue;
    if (kaldir) delete tuslar[bolum][tus];
    else eklenen.push(girdi);
  }
  if (kaldir) {
    for (const bolum of yeniBolumler) {
      if (nesne(tuslar[bolum]) && !Object.keys(tuslar[bolum]).length) delete tuslar[bolum];
    }
    delete kayit.tuslar;
  } else if (paketTuslari) {
    for (const [bolum, baglar] of Object.entries(nesneOku(paketTuslari))) {
      if (!/^(layout|mod):agent-paddock$/.test(bolum) || !nesne(baglar)) {
        throw new Error(`Invalid keybinding section in the package: ${bolum}`);
      }
      if (Object.hasOwn(tuslar, bolum) && !nesne(tuslar[bolum])) {
        yazdir(`Existing keybinding section kept: ${bolum}`);
        continue;
      }
      for (const [tus, deger] of Object.entries(baglar)) {
        if (eklenen.some((girdi) => girdi.bolum === bolum && girdi.tus === tus)) continue;
        const dolu = ["layout:agent-paddock", "mod:agent-paddock", "global", "terminal"].some((alan) =>
          nesne(tuslar[alan]) && Object.keys(tuslar[alan]).some((ad) => ad.toLowerCase() === tus.toLowerCase()));
        if (dolu) {
          yazdir(`Existing keybinding kept: ${bolum} / ${tus}`);
          continue;
        }
        if (!Object.hasOwn(tuslar, bolum)) {
          tuslar[bolum] = {};
          yeniBolumler.add(bolum);
        }
        Object.defineProperty(tuslar[bolum], tus, { value: deger, enumerable: true, writable: true, configurable: true });
        eklenen.push({ bolum, tus, deger });
      }
    }
    if (eklenen.length) kayit.tuslar = {
      eklenen, yeniBolumler: [...yeniBolumler], dosyaVardi: onceki?.dosyaVardi ?? true,
    };
    else delete kayit.tuslar;
  }

  if (isDeepStrictEqual(tuslar, nesneOku(dosya))) return;
  yedekle(tusAdi, dosya);
  const sil = kaldir && onceki?.dosyaVardi === false && !Object.keys(tuslar).length;
  planla(yol, dosya, sil ? null : { veri: json(tuslar), kip: dosya.kip }, "Will update Herdr keybindings");
}

function ayni(bir, iki) {
  return bir === iki || (bir && iki && bir.veri.equals(iki.veri) &&
    (process.platform === "win32" || bir.kip === iki.kip));
}

function klasorSil(yol) {
  try {
    fs.rmdirSync(yol);
  } catch (hata) {
    if (!["ENOENT", "ENOTEMPTY", "EEXIST"].includes(hata.code)) throw hata;
  }
}

function duzenSec(herdr, ad) {
  // Herdr dosya değişikliklerini kısa bir gecikmeyle görür.
  for (let deneme = 0; ; deneme++) {
    try {
      herdr.sec(ad);
      if (herdr.duzenOku() === ad) return;
      throw new Error(`Herdr did not confirm the layout change: ${ad}`);
    } catch (hata) {
      if (deneme === 5) throw hata;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
    }
  }
}

function geriAl(islem, herdr, yazdir, app) {
  const { gecis, adimlar, klasorler } = islem;
  let eksik = false;
  const dene = (is) => {
    try {
      is();
    } catch (hata) {
      yazdir(`Kept during rollback: ${hata.message}`);
      eksik = true;
    }
  };
  const duzeniGeriAl = () => {
    if (gecis && herdr.duzenOku() === gecis.sonra) duzenSec(herdr, gecis.once);
  };
  const geriAlinacak = ({ yol, once, sonra }) => {
    const mevcut = oku(yol);
    if (ayni(mevcut, once)) return false;
    if (!ayni(mevcut, sonra)) throw new Error(`The file changed later: ${yol}`);
    return true;
  };
  const klasoruGeriAl = (klasor) => {
    ebeveynleriDogrula(klasor);
    if (bilgi(klasor)?.isDirectory()) klasorSil(klasor);
  };
  const goreliYol = (yol) => path.relative(app, yol).split(path.sep).join("/");
  const yedekler = [];
  if (gecis?.sonra === "agent-paddock") dene(duzeniGeriAl);
  for (const adim of [...adimlar].reverse()) {
    if (yedekDeseni.test(goreliYol(adim.yol))) yedekler.push(adim);
    else dene(() => {
      if (geriAlinacak(adim)) yaz(adim.yol, adim.once, { app });
    });
  }
  if (gecis?.once === "agent-paddock") dene(duzeniGeriAl);
  const yedekKlasorleri = [];
  for (const klasor of klasorler) {
    if (goreliYol(klasor).split("/")[0] === ".agent-paddock-yedekler") yedekKlasorleri.push(klasor);
    else dene(() => klasoruGeriAl(klasor));
  }

  // Dosyalardan biri korunursa işlemdeki tüm yedekler elle kurtarma için kalır.
  const silinecek = [];
  for (const adim of yedekler) dene(() => {
    if (geriAlinacak(adim)) silinecek.push(adim);
  });
  const silinenler = [];
  if (!eksik) {
    for (const adim of silinecek) {
      dene(() => {
        if (!geriAlinacak(adim)) return;
        yaz(adim.yol, adim.once, { app });
        silinenler.push(adim);
      });
      if (eksik) break;
    }
    if (!eksik) {
      for (const klasor of yedekKlasorleri) dene(() => klasoruGeriAl(klasor));
    }
  }
  if (eksik) {
    for (const { yol, sonra } of silinenler) dene(() => {
      if (!oku(yol)) yaz(yol, sonra, { app });
    });
    for (const { yol } of yedekler) {
      if (fs.existsSync(yol)) yazdir(`Operation backup kept: ${yol}`);
    }
  }
  return eksik;
}

function zamanDamgasi() {
  return new Date().toISOString().replace(/[-:.]/g, "") + "-" + randomUUID();
}

function islemArsivle(gunluk, yazdir) {
  const arsiv = gunluk.replace(/\.json$/, `-${zamanDamgasi()}.json`);
  fs.renameSync(gunluk, arsiv);
  yazdir(`Operation record set aside: ${arsiv}`);
}

function islemOku(dosya, konum) {
  const islem = nesneOku(dosya);
  const izinli = (yol) => {
    const ad = path.relative(konum.app, yol).split(path.sep).join("/");
    return yol === konum.claude || ad === kayitAdi || ad === tusAdi || paketYolu(ad) ||
      (yedekDeseni.test(ad) && (
        paketYolu(ad.replace(yedekDeseni, "")) || [tusAdi, "claude/settings.json"].includes(ad.replace(yedekDeseni, ""))
      ));
  };
  const ustler = new Set();
  for (const adim of islem.adimlar) {
    if (!path.isAbsolute(adim.yol) || !izinli(adim.yol)) throw new Error("Invalid file path in the rollback record.");
    for (let ust = path.dirname(adim.yol); path.dirname(ust) !== ust; ust = path.dirname(ust)) ustler.add(ust);
    for (const durum of [adim.once, adim.sonra]) {
      if (durum) durum.veri = Buffer.from(durum.veri.data);
    }
  }
  if (islem.klasorler.some((yol) => !ustler.has(yol))) throw new Error("Invalid folder in the rollback record.");
  return islem;
}

function kilitle(yol) {
  const olustur = () => fs.writeFileSync(yol, String(process.pid), { flag: "wx", mode: 0o600 });
  try {
    olustur();
    return;
  } catch (hata) {
    if (hata.code !== "EEXIST") throw hata;
  }
  const kilit = bilgi(yol);
  if (!kilit) return olustur();
  const icerik = oku(yol)?.veri.toString().trim() ?? "";
  const sahip = /^\d+$/.test(icerik) ? Number(icerik) : NaN;
  let gecersiz = Date.now() - kilit.mtimeMs > 10 * 60_000;
  if (Number.isInteger(sahip) && sahip > 0 && sahip <= 0x7fffffff) {
    try {
      process.kill(sahip, 0);
      gecersiz = false;
    } catch (hata) {
      gecersiz = hata.code === "ESRCH";
    }
  }
  const son = bilgi(yol);
  if (gecersiz && son && son.ino === kilit.ino && son.mtimeMs === kilit.mtimeMs &&
      oku(yol)?.veri.toString().trim() === icerik) {
    fs.unlinkSync(yol);
    return olustur();
  }
  throw new Error(`Setup is locked. If no other install or uninstall is running, delete this file and try again: ${yol}`);
}

function elleDuzen(herdr, ad, yazdir) {
  const kisayol = process.platform === "darwin" ? "Cmd+Shift+L" : "Ctrl+Shift+L";
  yazdir(`Open Herdr and press ${kisayol} to switch to the ${ad === "agent-paddock" ? "Agent Paddock" : ad} layout.`);
  if (!herdr.program) return;
  const ps = (deger) => "'" + deger.replaceAll("'", "''") + "'";
  const arg = process.platform === "win32" ? ps : tirnak;
  const bas = process.platform === "win32" ? "& " : "";
  yazdir(`To select the layout from a terminal: ${bas}${arg(herdr.program)} do layout.switch --name ${ad === "agent-paddock" ? ad : arg(ad)}`);
}

function bosModKlasorleriniSil(klasor) {
  ebeveynleriDogrula(klasor);
  if (!bilgi(klasor)?.isDirectory()) return;
  for (const girdi of fs.readdirSync(klasor, { withFileTypes: true })) {
    if (girdi.isDirectory()) bosModKlasorleriniSil(path.join(klasor, girdi.name));
  }
  klasorSil(klasor);
}

function hazirla({ kaldir, kota, konum, herdr, yazdir, kaynak }) {
  const kayitYolu = path.join(konum.app, kayitAdi);
  const eskiKayit = oku(kayitYolu);
  if (kaldir && !eskiKayit) {
    yazdir("No Agent Paddock installation to remove.");
    return null;
  }
  const kayit = kayitOku(eskiKayit);
  const adimlar = [];
  const klasorler = new Set();
  const islemKimligi = zamanDamgasi();
  function planla(yol, once, sonra, aciklama) {
    if (ayni(once, sonra)) return;
    if (sonra) {
      for (let ust = path.dirname(yol); !bilgi(ust); ust = path.dirname(ust)) klasorler.add(ust);
    }
    if (aciklama) yazdir(`${aciklama}: ${yol}`);
    adimlar.push({ yol, once, sonra });
  }
  function yedekle(ad, dosya, ozel = false) {
    const yedek = `.agent-paddock-yedekler/${islemKimligi}/${ad}`;
    planla(path.join(konum.app, yedek), null, ozel ? { ...dosya, kip: 0o600 } : dosya, "Will back up");
    return yedek;
  }

  const dosyalar = kaldir ? new Map() : new Map([
    [duzen, { ...oku(path.join(kaynak, duzen)), kip: 0o644 }],
    ...paketDosyalari(path.resolve(kaynak, modKoku), modKoku),
  ]);
  if (!kaldir && !dosyalar.get(duzen).veri) throw new Error("The Agent Paddock layout is missing from the package.");
  // Mod, kurulumun yeni bir düzen yazdığını bu özetten anlar; kaldırmada diğer dosyalarla silinir.
  if (!kaldir) dosyalar.set(modKoku + "paket-ozeti.txt", { veri: Buffer.from(ozet(dosyalar.get(duzen).veri) + "\n"), kip: 0o644 });

  const paketDuzeni = () => dosyalar.get(duzen) ?? oku(path.join(kaynak, duzen));
  for (const [ad, yeni] of dosyalar) {
    if (!paketYolu(ad)) throw new Error(`Invalid package file name: ${ad}`);
    const yol = path.join(konum.app, ad);
    const once = oku(yol);
    const eski = kayit.dosyalar[ad];
    let yedek = eski?.yedek ?? null;
    if (once && !bizimDosya(ad, once, eski, paketDuzeni)) yedek = yedekle(ad, once);
    // Temayla değişmiş düzenin de kopyası kalsın; kurulumdan önceki yedek korunur.
    else if (once && ozet(once.veri) !== eski.ozet) yedekle(ad, once);
    planla(yol, once, yeni, once ? "Will update" : "Will copy");
    kayit.dosyalar[ad] = {
      ozet: ozet(yeni.veri), yedek,
      ...(ad === duzen && { paketDuzeni: yeni.veri.toString("utf8") }),
    };
  }
  const claudeKalacak = claudePlanla({ kaldir, kota, kayit, konum, planla, yedekle, yazdir });
  if (kaldir && !claudeKalacak) kayit.claude = null;
  tusPlanla({ kaldir, kayit, konum, paketTuslari: dosyalar.get(modKoku + tusAdi), planla, yedekle, yazdir });
  for (const [ad, eski] of Object.entries(kayit.dosyalar)) {
    if (dosyalar.has(ad) || (ad === durumBetigi && claudeKalacak)) continue;
    const yol = path.join(konum.app, ad);
    const once = oku(yol);
    const yedek = eski.yedek && path.join(konum.app, eski.yedek);
    const bizim = once && bizimDosya(ad, once, eski, paketDuzeni);
    if (bizim && ozet(once.veri) !== eski.ozet) yedekle(ad, once);
    if (!bizim) {
      if (once) yazdir(`Changed file kept: ${yol}`);
      if (yedek) yazdir(`Backup of the previous file: ${yedek}`);
    } else if (yedek) {
      const geri = oku(yedek);
      if (!geri) throw new Error(`Backup to restore not found: ${yedek}`);
      planla(yol, once, geri, "Will restore from backup");
    } else {
      planla(yol, once, null, "Will remove");
    }
    delete kayit.dosyalar[ad];
  }

  const etkin = herdr.duzenOku();
  let gecis = null;
  if (kaldir) {
    if (etkin === "agent-paddock" && kayit.oncekiDuzen !== "agent-paddock") {
      gecis = { once: etkin, sonra: kayit.oncekiDuzen || "main" };
    } else if (!etkin) {
      elleDuzen(herdr, kayit.oncekiDuzen || "main", yazdir);
    }
  } else if (etkin && etkin !== "agent-paddock") {
    kayit.oncekiDuzen = etkin;
    gecis = { once: etkin, sonra: "agent-paddock" };
  } else if (etkin === "agent-paddock" && !eskiKayit && kayit.dosyalar[duzen].yedek) {
    kayit.oncekiDuzen = etkin;
  } else if (!etkin) {
    elleDuzen(herdr, "agent-paddock", yazdir);
  }
  if (gecis) yazdir(`Will select the ${gecis.sonra} layout in Herdr.`);
  const kayitKalacak = kaldir && Boolean(claudeKalacak || kayit.tuslar);
  planla(kayitYolu, eskiKayit, kaldir && !kayitKalacak ? null : { veri: json(kayit), kip: 0o600 });
  return { gecis, adimlar, kayitKalacak, klasorler: [...klasorler].sort((a, b) => b.length - a.length) };
}

/** Yarım kalan kurulum, kaldırma ya da geri almada false döner. */
export function calistir({ kaldir, kota, deneme }, {
  konum = yollar(),
  paketKoku = path.join(depo, "paket"),
  herdr,
  yazdir = console.log,
} = {}) {
  herdr = herdr === undefined
    ? herdrKomutlari(calistirilabilir(herdrAdaylari(process.env, process.platform)), konum.app)
    : herdr ?? herdrKomutlari(null, konum.app);
  if (!kaldir && herdr.program === null) {
    throw new Error("Herdr not found. Install the Herdr desktop app and try again.");
  }
  const kaynak = path.resolve(paketKoku);
  const app = path.resolve(konum.app);
  const goreli = path.relative(kaynak.toLowerCase(), app.toLowerCase());
  if (!goreli || (!goreli.startsWith(".." + path.sep) && goreli !== ".." && !path.isAbsolute(goreli))) {
    throw new Error("The Herdr location must be outside the package folder.");
  }
  const secenek = { kaldir, kota, konum, herdr, kaynak, yazdir: deneme ? (metin) => yazdir("Dry run · " + metin) : yazdir };
  const gunluk = path.join(app, ".agent-paddock-islem.json");
  const kilit = path.join(app, ".agent-paddock-kurulum.lock");
  if (deneme) {
    if (oku(gunluk)) secenek.yazdir("The unfinished operation will be rolled back on a real run. Then try again.");
    else hazirla(secenek);
    return;
  }
  ebeveynleriDogrula(app);
  const appVardi = bilgi(app);
  if (kaldir && !appVardi) {
    yazdir("No Agent Paddock installation to remove.");
    return;
  }
  fs.mkdirSync(app, { recursive: true, mode: 0o700 });
  kilitle(kilit);
  try {
    const yarim = oku(gunluk);
    if (yarim) {
      const eksik = geriAl(islemOku(yarim, konum), herdr, yazdir, app);
      islemArsivle(gunluk, yazdir);
      if (eksik) {
        yazdir("The other steps were rolled back. Run the command again to continue.");
        return false;
      }
      yazdir("The unfinished operation was rolled back.");
    }
    const islem = hazirla(secenek);
    if (!islem || (!kaldir && !islem.adimlar.length && !islem.gecis)) return;
    yaz(gunluk, { veri: json(islem), kip: 0o600 });
    try {
      const { gecis, adimlar } = islem;
      if (gecis && kaldir) duzenSec(herdr, gecis.sonra);
      for (const { yol, once, sonra } of adimlar) {
        if (!ayni(oku(yol), once)) throw new Error(`The file changed during the operation: ${yol}`);
        yaz(yol, sonra, { app });
      }
      if (gecis && !kaldir) duzenSec(herdr, gecis.sonra);
      fs.unlinkSync(gunluk);
    } catch (hata) {
      let eksik;
      try {
        eksik = geriAl(islem, herdr, yazdir, app);
        if (eksik) islemArsivle(gunluk, yazdir);
        else fs.unlinkSync(gunluk);
      } catch (geriHata) {
        throw new Error(`${hata.message}\nRollback could not finish: ${geriHata.message}\nOperation record: ${gunluk}`);
      }
      throw new Error(`${hata.message}\n${eksik ? "Unchanged steps were rolled back." : "The operation was rolled back."}`);
    }
    if (kaldir) {
      bosModKlasorleriniSil(path.resolve(app, modKoku));
      yazdir(islem.kayitKalacak ? "Uninstall partly finished. Fix the kept settings and run it again." : "Agent Paddock removed.");
      return !islem.kayitKalacak;
    } else {
      yazdir("Agent Paddock is ready.");
    }
  } finally {
    fs.unlinkSync(kilit);
    if (!appVardi) klasorSil(app);
  }
}

// Eski Türkçe bayraklar takma ad olarak çalışır.
const TAKMA_ADLAR = { "--deneme": "--dry-run", "--claude-kota": "--claude-usage" };

function ana(args) {
  const [is, ...ham] = args;
  const bayraklar = ham.map((ad) => TAKMA_ADLAR[ad] ?? ad);
  if (!["kur", "kaldir"].includes(is) ||
      bayraklar.some((ad) => !["--dry-run", ...(is === "kur" ? ["--claude-usage"] : [])].includes(ad))) {
    throw new Error("Usage: install [--dry-run] [--claude-usage] or uninstall [--dry-run]");
  }
  const tamam = calistir({ kaldir: is === "kaldir", kota: bayraklar.includes("--claude-usage"), deneme: bayraklar.includes("--dry-run") });
  if (tamam === false) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (Number(process.versions.node.split(".")[0]) < 20) throw new Error("Node.js 20 or later is required.");
    ana(process.argv.slice(2));
  } catch (hata) {
    console.error(`Agent Paddock: ${hata.message}`);
    process.exitCode = 1;
  }
}
