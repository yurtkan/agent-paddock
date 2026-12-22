import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { agyCoz, claudeCoz, codexCoz, tahmin } from "../paket/mods/kokpit/cekirdek/kota.js";

const simdi = Date.parse("2026-12-22T01:30:53.494Z");
const saat = 60 * 60 * 1000;
const codexVerisi = {
  limit_id: "codex",
  primary: { used_percent: 14, window_minutes: 10080, resets_at: 1798451796 },
  secondary: { used_percent: 10, window_minutes: 300, resets_at: 1797918448 },
};
const claudeVerisi = {
  five_hour: { used_percentage: 41, resets_at: 1797918448 },
  seven_day: { used_percentage: 63, resets_at: 1798451796 },
};
const agyVerisi = {
  command: { data: { groups: [
    { name: "Gemini Models", buckets: [
      { id: "gemini-weekly", window: "weekly", remaining_fraction: 0.00099, reset_time: "2026-12-26T23:23:18Z" },
    ] },
    { name: "Diğer Modeller", buckets: [
      { window: "weekly", remaining_fraction: 0.3, reset_time: "2026-12-27T23:23:18Z" },
      { window: "weekly", remaining_fraction: 0, reset_time: "2026-12-20T00:00:00Z" },
    ] },
  ] } },
};

function geciciEv(t) {
  const ev = mkdtempSync(join(tmpdir(), "kokpit-kota-"));
  t.after(() => rmSync(ev, { recursive: true, force: true }));
  return ev;
}

function betikYolu(betik) {
  return fileURLToPath(new URL("../paket/mods/kokpit/araclar/" + betik, import.meta.url));
}

function ortam(ev) {
  return { ...process.env, HOME: ev, USERPROFILE: ev, CODEX_HOME: join(ev, "codex"), PATH: ev };
}

function calistir(betik, ev, girdi, baslangic) {
  const yol = betikYolu(betik);
  const args = baslangic ? ["--input-type=module", "-e", baslangic, yol] : [yol];
  const sonuc = spawnSync(process.execPath, args, {
    env: ortam(ev),
    input: girdi,
    encoding: "utf8",
    timeout: 20_000,
  });
  assert.ifError(sonuc.error);
  assert.equal(sonuc.status, 0, sonuc.stderr);
  assert.equal(sonuc.stderr, "");
  assert.match(sonuc.stdout, /^[^\r\n]+\n$/);
  return sonuc.stdout;
}

test("Codex pencereleri süreye göre eşleşir ve zamanlar milisaniyeye çevrilir", () => {
  assert.deepEqual(codexCoz(codexVerisi, simdi - 500, simdi), {
    id: "codex", ad: "Codex", durum: "tamam", mesaj: null, veriZamani: simdi - 500,
    pencereler: [
      { id: "5saat", yuzde: 10, pencereDk: 300, yenilenme: 1797918448000 },
      { id: "hafta", yuzde: 14, pencereDk: 10080, yenilenme: 1798451796000 },
    ],
  });
  assert.equal(codexCoz({ ...codexVerisi, limit_id: "başka-limit" }, simdi, simdi).durum, "veri-yok");
  assert.equal(codexCoz({ ...codexVerisi, limit_id: null }, simdi, simdi).durum, "veri-yok");
});

test("Antigravity geçerli pencereler arasında en fazla kullanılanı seçer", () => {
  const kota = agyCoz(agyVerisi, simdi);
  assert.equal(kota.veriZamani, simdi);
  assert.deepEqual(kota.pencereler, [
    { id: "hafta", yuzde: (1 - 0.00099) * 100, pencereDk: 10080, yenilenme: Date.parse("2026-12-26T23:23:18Z") },
  ]);
});

test("Claude geçmiş pencereyi sıfırlar ve eksik alanları kabul eder", () => {
  const kota = claudeCoz({ veriZamani: simdi, rate_limits: claudeVerisi }, 1797918448000);
  assert.equal(kota.veriZamani, simdi);
  assert.deepEqual(kota.pencereler, [
    { id: "5saat", yuzde: 0, pencereDk: 300, yenilenme: null },
    { id: "hafta", yuzde: 63, pencereDk: 10080, yenilenme: 1798451796000 },
  ]);
  assert.equal(claudeCoz({ rate_limits: { five_hour: { used_percentage: 0 } } }, simdi).pencereler[0].yenilenme, null);
  assert.equal(claudeCoz({ rate_limits: { five_hour: { resets_at: 1797918448 } } }, simdi).durum, "veri-yok");
  assert.equal(codexCoz({ primary: { used_percent: 50 } }, null, simdi).durum, "veri-yok");
  assert.equal(agyCoz(null, simdi).durum, "veri-yok");
});

test("Tahmin tükenme anını hesaplar ve %5 dolmadan tahmin üretmez", () => {
  const pencere = { yuzde: 80, pencereDk: 300, yenilenme: simdi + 2.5 * saat };
  assert.deepEqual(tahmin(pencere, simdi), {
    gecenYuzde: 50, tahminYuzde: 160, bitisZamani: simdi + 0.625 * saat, asiyor: true,
  });
  assert.deepEqual(tahmin({ ...pencere, yuzde: 20 }, simdi), {
    gecenYuzde: 50, tahminYuzde: 40, bitisZamani: null, asiyor: false,
  });
  assert.equal(tahmin({ ...pencere, yenilenme: simdi + 4.8 * saat }, simdi).tahminYuzde, null);
  assert.equal(tahmin({ ...pencere, yenilenme: simdi + 4.75 * saat }, simdi).gecenYuzde, 5);
  assert.equal(tahmin({ ...pencere, yenilenme: null }, simdi).tahminYuzde, null);
});

test("Kota komutu blok sınırındaki Codex kaydını bulur ve bozuk Claude dosyasından etkilenmez", (t) => {
  const ev = geciciEv(t);
  const oturumlar = join(ev, "codex", "sessions", "2026", "12", "22");
  mkdirSync(oturumlar, { recursive: true });
  mkdirSync(join(ev, ".kokpit"));
  writeFileSync(join(ev, ".kokpit", "claude-kota.json"), "{");
  const eski = JSON.stringify({ payload: { rate_limits: { primary: { used_percent: 1, window_minutes: 300 } } } });
  const yeni = JSON.stringify({
    timestamp: new Date(simdi).toISOString(),
    payload: { rate_limits: { primary: { used_percent: 10, window_minutes: 300 } } },
  });
  const kuyruk = '\r\n{"payload":{"rate_limits":\n' + "x".repeat(256 * 1024);
  const anahtarOrtasi = yeni.indexOf("rate_limits") + 5;
  const dolgu = 5 * 64 * 1024 - (yeni.length - anahtarOrtasi + kuyruk.length);
  const dosya = join(oturumlar, "eski.jsonl");
  writeFileSync(dosya, eski + "\n" + yeni + kuyruk + "x".repeat(dolgu));
  utimesSync(dosya, 1, 1);
  writeFileSync(join(oturumlar, "yeni.jsonl"), "bozuk\n{}");
  const { araclar } = JSON.parse(calistir("kota.mjs", ev));
  const [claude, codex, agy] = araclar;
  assert.equal(claude.durum, "hata");
  assert.equal(codex.pencereler[0].yuzde, 10);
  assert.equal(codex.veriZamani, simdi);
  assert.equal(agy.durum, "veri-yok");
});

test("Kota komutu yalnızca en yeni 20 Codex dosyasının içeriğine bakar", (t) => {
  const ev = geciciEv(t);
  const oturumlar = join(ev, "codex", "sessions", "2026", "12", "22");
  mkdirSync(oturumlar, { recursive: true });
  for (let i = 0; i <= 20; i++) {
    const dosya = join(oturumlar, i + ".jsonl");
    writeFileSync(dosya, i === 0 ? JSON.stringify({ payload: { rate_limits: codexVerisi } }) : "{}");
    utimesSync(dosya, i + 1, i + 1);
  }
  const { araclar } = JSON.parse(calistir("kota.mjs", ev));
  assert.equal(araclar[0].mesaj, "Claude Code'u bir kez açınca görünür.");
  assert.equal(araclar[1].durum, "veri-yok");
});

test("Codex başka limitleri ve boş kayıtları geçerek eski biçimi okuyabilir", (t) => {
  const ev = geciciEv(t);
  const oturumlar = join(ev, "codex", "sessions", "2026", "12", "22");
  mkdirSync(oturumlar, { recursive: true });
  const pencere = (used_percent) => ({ used_percent, window_minutes: 300 });
  const satir = (rate_limits) => JSON.stringify({ payload: { rate_limits } });
  const dosya = join(oturumlar, "eski.jsonl");
  writeFileSync(dosya, [
    satir({ primary: pencere(17) }),
    satir({ limit_id: "codex", primary: null, secondary: null }),
    satir({ limit_id: "codex-other", primary: pencere(92) }),
  ].join("\n"));
  utimesSync(dosya, 1, 1);
  writeFileSync(join(oturumlar, "yeni.jsonl"), satir({ limit_id: "codex", primary: {} }));
  const { araclar } = JSON.parse(calistir("kota.mjs", ev));
  assert.equal(araclar[1].pencereler[0].yuzde, 17);
});

test("Kota komutu Antigravity JSON çıktısını okur", { skip: process.platform === "win32" }, (t) => {
  const ev = geciciEv(t);
  const kova = { window: "weekly", remaining_fraction: 0.25, reset_time: "2099-01-01T00:00:00Z" };
  const json = JSON.stringify({ command: { data: { groups: [{ buckets: [kova] }] } } });
  writeFileSync(join(ev, "agy"), '#!/bin/sh\n[ "$1 $2" = "usage --json" ] || exit 1\nprintf "%s\\n" \'' + json + "'\n", {
    mode: 0o700,
  });
  const { araclar } = JSON.parse(calistir("kota.mjs", ev));
  assert.equal(araclar[2].pencereler[0].yuzde, 75);
});

function windowsAgyCalistir(ev, exeVar) {
  const baslangic = String.raw`
    import assert from "node:assert/strict";
    import cp from "node:child_process";
    import { syncBuiltinESMExports } from "node:module";
    import { pathToFileURL } from "node:url";
    import { promisify } from "node:util";

    Object.defineProperty(process, "platform", { value: "win32" });
    const exe = "C:\\Program Files\\Antigravity\\agy.EXE";
    const exeVar = ${exeVar};
    const komutlar = [];
    cp.execFile = () => assert.fail("Alt süreç çalıştırıldı");
    cp.execFile[promisify.custom] = async (komut, args, opts) => {
      komutlar.push(komut);
      assert.equal(opts.shell, false);
      if (komut === "agy") {
        const hata = Object.assign(new Error("bulunamadı"), { code: "ENOENT" });
        throw hata;
      }
      if (komut === "where.exe") {
        assert.deepEqual(args, ["agy"]);
        return { stdout: "C:\\Antigravity\\agy.cmd\r\n" + (exeVar ? exe + "\r\n" : "") };
      }
      assert.equal(komut, exe);
      assert.deepEqual(args, ["usage", "--json"]);
      assert.equal(opts.timeout, 15_000);
      const kova = { window: "weekly", remaining_fraction: 0.2 };
      return { stdout: JSON.stringify({ command: { data: { groups: [{ buckets: [kova] }] } } }) };
    };
    syncBuiltinESMExports();
    await import(pathToFileURL(process.argv[1]));
    assert.deepEqual(komutlar, exeVar ? ["agy", "where.exe", exe] : ["agy", "where.exe"]);
  `;
  return JSON.parse(calistir("kota.mjs", ev, undefined, baslangic)).araclar[2];
}

test("Windows'ta Antigravity where.exe çıktısındaki .exe ile kabuksuz çalışır", (t) => {
  assert.equal(windowsAgyCalistir(geciciEv(t), true).pencereler[0].yuzde, 80);
});

test("Windows'ta yalnızca .cmd varsa Antigravity veri yok iletisi döndürür", (t) => {
  const agy = windowsAgyCalistir(geciciEv(t), false);
  assert.equal(agy.durum, "veri-yok");
  assert.equal(agy.mesaj, "Antigravity komutu bulunamadı.");
});

test("Herdr giriş kabuğuna 15 sn, kota betiğine 20 sn verir ve Node yolunu saklar", async (t) => {
  const taklit = Symbol.for("kokpit-kota-test-herdr");
  const cagrilar = [];
  globalThis[taklit] = {
    appHome: () => "/Herdr Test",
    checking: () => false,
    window: () => ({ platform: "macos" }),
    async exec(komut, args, opts) {
      cagrilar.push({ komut, args, opts });
      if (komut === "node") throw new Error("PATH boş");
      const stdout = komut === "/bin/sh" ? "__kokpit_node__/nvm/node\n" : '{"okundu":1,"araclar":[]}';
      return { code: 0, stdout, stderr: "" };
    },
  };
  t.after(() => { delete globalThis[taklit]; });
  const yol = new URL("../paket/mods/kokpit/ortak/kota.js", import.meta.url);
  const kaynak = readFileSync(yol, "utf8").replace(
    /import .* from "herdr";/,
    'const { exec, appHome, checking, window } = globalThis[Symbol.for("kokpit-kota-test-herdr")];',
  );
  const { kotaOku, nodeCalistir } = await import("data:text/javascript;base64," + Buffer.from(kaynak).toString("base64"));
  assert.deepEqual(await kotaOku(), { okundu: 1, araclar: [] });
  await nodeCalistir("pano.mjs", ["liste"], { cwd: "/proje" });
  assert.deepEqual(cagrilar.map(({ komut, opts }) => [komut, opts.timeout]), [
    ["node", 5000], ["/bin/sh", 15_000], ["/nvm/node", 20_000], ["/nvm/node", 30_000],
  ]);
  assert.deepEqual(cagrilar[3].args, ["/Herdr Test/mods/kokpit/araclar/pano.mjs", "liste"]);
  assert.equal(cagrilar[3].opts.cwd, "/proje");
});

test("Claude durum satırı tek satır yazar ve yalnızca kota alanlarını saklar", (t) => {
  const ev = geciciEv(t);
  const dosya = join(ev, ".kokpit", "claude-kota.json");
  const durum = (veri) => calistir("claude-durum.mjs", ev, veri);
  const girdi = JSON.stringify({
    model: { display_name: "Claude\nSonnet" },
    context_window: { used_percentage: 17 },
    rate_limits: { ...claudeVerisi, seven_day: { ...claudeVerisi.seven_day, fazladan: "veri" } },
    session_id: "saklanmayacak",
  });
  assert.equal(durum(girdi), "Claude Sonnet · Bağlam %17 · 5 saat %41 · Hafta %63\n");
  const metin = readFileSync(dosya, "utf8");
  const kayit = JSON.parse(metin);
  assert.deepEqual(Object.keys(kayit).sort(), ["rate_limits", "veriZamani"]);
  assert.ok(Number.isFinite(kayit.veriZamani));
  assert.deepEqual(kayit.rate_limits, claudeVerisi);
  assert.deepEqual(readdirSync(join(ev, ".kokpit")), ["claude-kota.json"]);
  const { araclar } = JSON.parse(calistir("kota.mjs", ev));
  assert.equal(araclar[0].durum, "tamam");
  assert.equal(araclar[0].veriZamani, kayit.veriZamani);
  assert.equal(durum("{"), "Claude · Bağlam —\n");
  assert.equal(durum("{}"), "Claude · Bağlam —\n");
  assert.equal(readFileSync(dosya, "utf8"), metin);
  assert.equal(existsSync(join(ev, ".claude")), false);
});

test("Claude önbelleğe yazamadığında durum satırını korur", (t) => {
  const ev = geciciEv(t);
  writeFileSync(join(ev, ".kokpit"), "klasör değil");
  const girdi = JSON.stringify({ rate_limits: { five_hour: claudeVerisi.five_hour } });
  assert.equal(calistir("claude-durum.mjs", ev, girdi), "Claude · Bağlam — · 5 saat %41\n");
});

test("Claude aynı kota ölçümü geldiğinde veri zamanını yeniler", (t) => {
  const ev = geciciEv(t);
  const dosya = join(ev, ".kokpit", "claude-kota.json");
  calistir("claude-durum.mjs", ev, JSON.stringify({ rate_limits: claudeVerisi }));
  const eskiZaman = Date.UTC(2025, 0, 1);
  writeFileSync(dosya, JSON.stringify({ veriZamani: eskiZaman, rate_limits: claudeVerisi }));

  calistir("claude-durum.mjs", ev, JSON.stringify({ rate_limits: { five_hour: claudeVerisi.five_hour } }));
  const guncel = JSON.parse(readFileSync(dosya, "utf8"));
  assert.ok(guncel.veriZamani > eskiZaman);
  assert.deepEqual(guncel.rate_limits, claudeVerisi);
});

test("Claude pencereleri birleştirir ve eski ya da gerileyen kota verisini yazmaz", (t) => {
  const ev = geciciEv(t);
  const dosya = join(ev, ".kokpit", "claude-kota.json");
  const yaz = (rate_limits) => calistir("claude-durum.mjs", ev, JSON.stringify({ rate_limits }));
  const oku = () => readFileSync(dosya, "utf8");
  const pencere = claudeVerisi.five_hour;
  yaz(claudeVerisi);
  const onceki = oku();
  yaz({ five_hour: { used_percentage: 90, resets_at: pencere.resets_at - 1 } });
  yaz({ five_hour: { ...pencere, used_percentage: 11 } });
  assert.equal(oku(), onceki);

  const artmis = { ...pencere, used_percentage: 50 };
  yaz({ five_hour: artmis });
  assert.deepEqual(JSON.parse(oku()).rate_limits, { ...claudeVerisi, five_hour: artmis });

  const yeni = { used_percentage: 2, resets_at: pencere.resets_at + 1 };
  yaz({ five_hour: yeni });
  assert.deepEqual(JSON.parse(oku()).rate_limits, { ...claudeVerisi, five_hour: yeni });

  writeFileSync(dosya, "{");
  yaz({ five_hour: yeni });
  assert.deepEqual(JSON.parse(oku()).rate_limits, { five_hour: yeni });
});

test("Eşzamanlı Claude durum satırları birbirinin penceresini silmez", async (t) => {
  const ev = geciciEv(t);
  const { five_hour, seven_day } = claudeVerisi;
  await Promise.all([{ five_hour }, { seven_day }].map(async (rate_limits) => {
    const surec = spawn(process.execPath, [betikYolu("claude-durum.mjs")], {
      env: ortam(ev),
      stdio: ["pipe", "ignore", "pipe"],
    });
    let stderr = "";
    surec.stderr.setEncoding("utf8").on("data", (parca) => { stderr += parca; });
    surec.stdin.end(JSON.stringify({ rate_limits }));
    const [kod] = await once(surec, "close");
    assert.equal(kod, 0, stderr);
  }));
  const kayit = JSON.parse(readFileSync(join(ev, ".kokpit", "claude-kota.json"), "utf8"));
  assert.deepEqual(kayit.rate_limits, claudeVerisi);
});
