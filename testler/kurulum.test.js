import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { calistir, claudeNode, herdrAdaylari, yollar } from "../kurulum/kur.mjs";
import { temaDuzeni } from "../paket/mods/kokpit/cekirdek/temalar.js";
import { dilAyarla } from "../paket/mods/kokpit/cekirdek/dil.js";

dilAyarla("tr");

const kurulum = new URL("../kurulum/kur.mjs", import.meta.url);
const depo = fileURLToPath(new URL("../", import.meta.url));
const duzenDosyasi = "layouts/kokpit.json";
const betikDosyasi = "mods/kokpit/araclar/claude-durum.mjs";

function ornekPaket(kok) {
  const paketKoku = path.join(kok, "örnek paket");
  const dosyalar = {
    [duzenDosyasi]: '{"id":"root","type":"row","title":"Kokpit"}\n',
    "mods/kokpit/mod.json": '{"name":"Kokpit"}\n',
    "mods/kokpit/keys.json": JSON.stringify({
      "layout:kokpit": { "cmd-k": "kokpit.ara", "ctrl-shift-k": "kokpit.ara" },
      "mod:kokpit": { "ctrl-k": "kokpit.ara" },
    }),
    [betikDosyasi]: "process.stdout.write('Örnek durum satırı\\n');\n",
  };
  for (const [goreli, icerik] of Object.entries(dosyalar)) {
    const dosya = path.join(paketKoku, goreli);
    fs.mkdirSync(path.dirname(dosya), { recursive: true });
    fs.writeFileSync(dosya, icerik);
  }
  return paketKoku;
}

function ortam(t) {
  const kok = fs.mkdtempSync(path.join(fs.realpathSync(tmpdir()), "kokpit Çağrı "));
  t.after(() => fs.rmSync(kok, { recursive: true, force: true }));
  const paketKoku = ornekPaket(kok);
  const env = {
    ...process.env,
    HOME: path.join(kok, "ev"),
    USERPROFILE: path.join(kok, "ev"),
    APPDATA: path.join(kok, "roaming"),
    LOCALAPPDATA: path.join(kok, "yerel"),
    HERDR_APP_HOME: path.join(kok, "Herdr ayarları"),
    XDG_CONFIG_HOME: path.join(kok, "xdg"),
  };
  const konum = yollar(env);
  const duzen = path.join(konum.app, duzenDosyasi);
  const manifest = path.join(konum.app, ".kokpit-kurulum.json");
  const betik = path.join(konum.app, betikDosyasi);
  const cikti = [];
  let etkin = "terminals";
  const herdr = { duzenOku: () => etkin, sec(ad) { etkin = ad; } };
  function calis(secenek = {}) {
    calistir(secenek, { konum, paketKoku, herdr, yazdir: (metin) => cikti.push(metin) });
  }
  function ayarYaz(metin) {
    fs.mkdirSync(path.dirname(konum.claude), { recursive: true });
    fs.writeFileSync(konum.claude, metin);
  }
  return {
    kok, env, konum, paketKoku, duzen, manifest, betik, cikti, herdr, calis, ayarYaz,
    ayarOku: () => JSON.parse(fs.readFileSync(konum.claude, "utf8")),
    kayitOku: () => JSON.parse(fs.readFileSync(manifest, "utf8")),
  };
}

test("Herdr yolu Windows ve Unix üzerinde aynı önceliklerle çözülür", () => {
  const w = { USERPROFILE: "C:\\Çağrı Ev", APPDATA: "C:\\Çağrı Ev\\Roaming" };
  assert.deepEqual(yollar(w, "win32"), {
    app: "C:\\Çağrı Ev\\.config\\herdr-app",
    claude: "C:\\Çağrı Ev\\.claude\\settings.json",
  });
  assert.equal(yollar({ ...w, XDG_CONFIG_HOME: "D:\\Ayarlar" }, "win32").app, "D:\\Ayarlar\\herdr-app");
  assert.equal(yollar({ ...w, HERDR_APP_HOME: "D:\\Özel" }, "win32").app, "D:\\Özel");
  assert.equal(yollar({ HOME: "/gecici/Çağrı" }, "darwin").app, "/gecici/Çağrı/.config/herdr-app");
});

test("ilk kurulum kopyaları ve özetleri yazar, Claude seçime bağlıdır", (t) => {
  const o = ortam(t);
  o.calis();
  assert.equal(o.herdr.duzenOku(), "kokpit");
  assert.equal(o.kayitOku().oncekiDuzen, "terminals");
  assert.equal(fs.existsSync(o.konum.claude), false);
  assert.deepEqual(fs.readFileSync(o.betik), fs.readFileSync(path.join(o.paketKoku, betikDosyasi)));
  assert.equal(fs.lstatSync(o.betik).isSymbolicLink(), false);
  assert.match(o.kayitOku().dosyalar["layouts/kokpit.json"].ozet, /^[a-f\d]{64}$/);
});

test("yeniden kurulum günceller ve kaldırma çakışan ilk dosyayı geri koyar", (t) => {
  const o = ortam(t);
  fs.mkdirSync(path.dirname(o.duzen), { recursive: true });
  fs.writeFileSync(o.duzen, "önceden vardı");
  o.calis({ kota: true });
  const ilk = o.kayitOku();
  assert.equal(fs.readFileSync(path.join(o.konum.app, ilk.dosyalar["layouts/kokpit.json"].yedek), "utf8"), "önceden vardı");
  assert.equal(o.ayarOku().statusLine.type, "command");
  assert.ok((o.ayarOku().statusLine.command.includes(o.betik.replaceAll("\\", "/")) ||
    Buffer.from(o.ayarOku().statusLine.command.split(" ").at(-1), "base64").toString("utf16le").includes(o.betik)));
  // Bir önceki sürümün dosya ve özetini taklit et.
  const dosya = "eski Kokpit sürümü";
  fs.writeFileSync(o.duzen, dosya);
  ilk.dosyalar["layouts/kokpit.json"].ozet = createHash("sha256").update(dosya).digest("hex");
  fs.writeFileSync(o.manifest, JSON.stringify(ilk));
  o.calis();
  assert.deepEqual(fs.readFileSync(o.duzen), fs.readFileSync(path.join(o.paketKoku, duzenDosyasi)));
  assert.equal(o.kayitOku().dosyalar["layouts/kokpit.json"].yedek, ilk.dosyalar["layouts/kokpit.json"].yedek);
  o.calis({ kaldir: true });
  assert.equal(o.herdr.duzenOku(), "terminals");
  assert.equal(fs.readFileSync(o.duzen, "utf8"), "önceden vardı");
  for (const yol of [o.betik, o.konum.claude, o.manifest]) assert.equal(fs.existsSync(yol), false);
});

function duzenliOrtam(t) {
  const o = ortam(t);
  const paketDuzeni = path.join(o.paketKoku, duzenDosyasi);
  fs.writeFileSync(paketDuzeni, JSON.stringify({
    id: "root", type: "row", ui_font: "Geist", font_size: 13.5, terminal_line_height: 1.23, resizable: false,
    children: [
      { id: "ekranlar", type: "stack", active: "genel", children: [
        { id: "genel", type: "block", content: { mod: "kokpit", props: { active: "özel", size: { px: 24 }, font_size: 14 } } },
        { id: "ofis", type: "block" },
      ] },
      { id: "main", type: "block", size: { px: 200 }, content: { tab: "active", pane: { lone: false, focus_lone: false } } },
    ],
  }));
  return { ...o, paketDuzeni };
}

function duzenOku(yol) {
  return JSON.parse(fs.readFileSync(yol, "utf8"));
}

// Herdr'ın layout.set ile yazdığı gibi: tema renkleri, tıklamalar, farklı anahtar sırası.
function temaliYaz(o) {
  const duzen = temaDuzeni(duzenOku(o.duzen), { tema: "orman", zemin: "cam", vurgu: "#f0a6c8" });
  const { children, ...kok } = duzen;
  children[0].active = "ofis";
  children[1].hidden = true;
  children[1].size = { px: 245 };
  delete children[1].content.pane.lone;
  fs.writeFileSync(o.duzen, JSON.stringify({ children, ...kok, terminal_line_height: Math.fround(kok.terminal_line_height) }));
}

test("temayla değişen düzen güncellemeyi ve kaldırmayı bozmaz", (t) => {
  for (const onceden of [false, true]) {
    const o = duzenliOrtam(t);
    if (onceden) {
      fs.mkdirSync(path.dirname(o.duzen), { recursive: true });
      fs.writeFileSync(o.duzen, "önceden vardı");
    }
    o.calis();
    const ilk = o.kayitOku().dosyalar[duzenDosyasi];
    temaliYaz(o);
    const temali = fs.readFileSync(o.duzen);
    o.calis();
    assert.deepEqual(fs.readFileSync(o.duzen), fs.readFileSync(o.paketDuzeni));
    assert.equal(o.kayitOku().dosyalar[duzenDosyasi].yedek, ilk.yedek);
    const yedekler = path.join(o.konum.app, ".kokpit-yedekler");
    assert.ok(fs.readdirSync(yedekler).some((ad) => fs.readFileSync(path.join(yedekler, ad, duzenDosyasi)).equals(temali)));
    temaliYaz(o);
    o.calis({ kaldir: true });
    if (onceden) assert.equal(fs.readFileSync(o.duzen, "utf8"), "önceden vardı");
    else assert.equal(fs.existsSync(o.duzen), false);
  }
});

test("elle düzenlenen alanlar güncellemede yedeklenir, kaldırmada yerinde kalır", (t) => {
  const degisiklikler = {
    "kök yazı tipi": (d) => { d.ui_font = "Menlo"; },
    "kök yazı boyutu": (d) => { d.font_size = 15; },
    "yeniden boyutlandırma": (d) => { delete d.resizable; },
    "özel renk": (d) => { d.colors.accent = "#ab7831"; },
    "düğüm zemini": (d) => { d.children[0].children[1].background = "#123456"; },
    "elle eklenen düğüm": (d) => { d.children.push({ id: "ozel", type: "block" }); },
    "kök boyutu": (d) => { d.size = { px: 80 }; },
    "yığın dışındaki active": (d) => { d.children[1].active = "ofis"; },
    "geçersiz yığın seçimi": (d) => { d.children[0].active = "olmayan"; },
    "yığın çocuğuna eklenen boyut": (d) => { d.children[0].children[1].size = { px: 60 }; },
    "mod özelliğindeki size": (d) => { d.children[0].children[0].content.props.size = { px: 100 }; },
    "başka bir bölme seçeneği": (d) => { delete d.children[1].content.pane.focus_lone; },
    "küçük fakat gerçek satır yüksekliği değişikliği": (d) => { d.terminal_line_height = 1.23001; },
  };
  for (const [ad, degistir] of Object.entries(degisiklikler)) {
    const o = duzenliOrtam(t);
    o.calis();
    temaliYaz(o);
    const d = duzenOku(o.duzen);
    degistir(d);
    const duzenleme = JSON.stringify(d);
    fs.writeFileSync(o.duzen, duzenleme);
    o.calis();
    const { yedek } = o.kayitOku().dosyalar[duzenDosyasi];
    assert.ok(yedek, ad);
    assert.equal(fs.readFileSync(path.join(o.konum.app, yedek), "utf8"), duzenleme, ad);
    assert.deepEqual(fs.readFileSync(o.duzen), fs.readFileSync(o.paketDuzeni), ad);

    fs.writeFileSync(o.duzen, duzenleme);
    o.calis({ kaldir: true });
    assert.equal(fs.readFileSync(o.duzen, "utf8"), duzenleme, ad);
  }
});

test("Herdr'ın f32 karşılığı ve bölmenin lone varsayılanı kullanıcı düzenlemesi sayılmaz", (t) => {
  const o = duzenliOrtam(t);
  o.calis();
  const d = duzenOku(o.duzen);
  d.terminal_line_height = 1.2300000190734863;
  delete d.children[1].content.pane.lone;
  fs.writeFileSync(o.duzen, JSON.stringify(d));
  o.calis({ kaldir: true });
  assert.equal(fs.existsSync(o.duzen), false);
});

test("önceki paketin temalı düzeni kayıtlı paketle doğrulanır", (t) => {
  for (const kaldir of [false, true]) {
    const o = duzenliOrtam(t);
    o.calis();
    temaliYaz(o);
    const yeni = duzenOku(o.paketDuzeni);
    yeni.children.push({ id: "yeni", type: "block" });
    fs.writeFileSync(o.paketDuzeni, JSON.stringify(yeni));
    o.calis({ kaldir });
    if (kaldir) assert.equal(fs.existsSync(o.duzen), false);
    else {
      assert.equal(o.kayitOku().dosyalar[duzenDosyasi].yedek, null);
      assert.deepEqual(duzenOku(o.duzen), yeni);
    }
  }
});

test("eski kayıtta paket kopyası yoksa yalnızca özeti eşleşen eldeki paket kullanılır", (t) => {
  for (const paketDegisti of [false, true]) {
    const o = duzenliOrtam(t);
    o.calis();
    temaliYaz(o);
    const temali = fs.readFileSync(o.duzen);
    const kayit = o.kayitOku();
    delete kayit.dosyalar[duzenDosyasi].paketDuzeni;
    fs.writeFileSync(o.manifest, JSON.stringify(kayit));
    if (paketDegisti) fs.appendFileSync(o.paketDuzeni, "\n");
    o.calis({ kaldir: true });
    if (paketDegisti) assert.deepEqual(fs.readFileSync(o.duzen), temali);
    else assert.equal(fs.existsSync(o.duzen), false);
  }
});

test("yabancı statusLine ve bozuk Claude JSON aynı baytlarla korunur", (t) => {
  const o = ortam(t);
  for (const ayar of ['{"statusLine": {"type":"command","command":"node baska.mjs"}}', '{"bozuk"']) {
    o.ayarYaz(ayar);
    o.calis({ kota: true });
    assert.equal(fs.readFileSync(o.konum.claude, "utf8"), ayar);
  }
  assert.match(o.cikti.join("\n"), /is already set[\s\S]*invalid JSON/);
});

test("eski depo statusLine yolu taşınır ve diğer ayarlar korunur", (t) => {
  const o = ortam(t);
  const betik = path.join(depo, "paket/mods/kokpit/araclar/claude-durum.mjs");
  const onceki = { type: "command", command: `node "${betik}"`, padding: 2 };
  o.ayarYaz(JSON.stringify({ statusLine: onceki, model: "sonnet" }));
  o.calis({ kota: true });
  const ayar = o.ayarOku();
  assert.notEqual(ayar.statusLine.command, onceki.command);
  assert.equal(ayar.statusLine.padding, 2);
  ayar.model = "opus";
  o.ayarYaz(JSON.stringify(ayar));
  o.calis({ kaldir: true });
  assert.deepEqual(o.ayarOku(), { statusLine: onceki, model: "opus" });
});

test("kaldırma kullanıcının değiştirdiği dosya ve statusLine değerini korur", (t) => {
  const o = ortam(t);
  o.calis({ kota: true });
  fs.writeFileSync(o.duzen, "kullanıcı düzeni");
  o.ayarYaz('{"statusLine":null}');
  o.herdr.sec("main");
  o.calis({ kaldir: true });
  assert.equal(fs.readFileSync(o.duzen, "utf8"), "kullanıcı düzeni");
  assert.deepEqual(o.ayarOku(), { statusLine: null });
  assert.equal(o.herdr.duzenOku(), "main");
  assert.match(o.cikti.join("\n"), /Changed file kept/);
});

test("deneme hiçbir dosya yazmaz ve düzeni değiştirmez", (t) => {
  const o = ortam(t);
  o.calis({ deneme: true, kota: true });
  assert.equal(o.herdr.duzenOku(), "terminals");
  assert.deepEqual(fs.readdirSync(o.kok), [path.basename(o.paketKoku)]);
  assert.match(o.cikti.join("\n"), /Dry run · Will copy[\s\S]*Will set Claude statusLine/);
});

test("düzen değişimi sırasında hata önceki dosyaları ve Claude ayarlarını geri getirir", (t) => {
  const o = ortam(t);
  fs.mkdirSync(path.dirname(o.duzen), { recursive: true });
  fs.writeFileSync(o.duzen, "eski dosya");
  o.ayarYaz('{"model":"opus"}');
  o.herdr.sec = () => {
    assert.ok(fs.existsSync(o.betik));
    assert.ok(o.ayarOku().statusLine);
    throw new Error("Deneme hatası");
  };
  assert.throws(() => o.calis({ kota: true }), /Deneme hatası[\s\S]*The operation was rolled back/);
  assert.equal(fs.readFileSync(o.duzen, "utf8"), "eski dosya");
  assert.equal(fs.readFileSync(o.konum.claude, "utf8"), '{"model":"opus"}');
  assert.deepEqual(fs.readdirSync(o.konum.app), ["layouts"]);
});

test("kesintiden sonraki çalıştırma yarım işlemi geri alır", (t) => {
  const o = ortam(t);
  const sonuc = spawnSync(process.execPath, ["--input-type=module", "-e", `
    import { calistir } from ${JSON.stringify(kurulum.href)};
    calistir({ kota: true }, {
      paketKoku: ${JSON.stringify(o.paketKoku)},
      herdr: { duzenOku: () => "main", sec: () => process.exit(71) },
      yazdir() {},
    });
  `], { env: o.env, encoding: "utf8" });
  assert.equal(sonuc.status, 71, sonuc.stderr);
  assert.ok(fs.existsSync(o.betik));
  o.calis();
  assert.ok(fs.existsSync(o.betik));
  assert.equal(fs.existsSync(o.konum.claude), false);
  assert.match(o.cikti.join("\n"), /The unfinished operation was rolled back/);
});

test("sembolik bağ üzerinden hiçbir dosya değişmez", { skip: process.platform === "win32" }, (t) => {
  const o = ortam(t);
  const dis = path.join(o.kok, "korunan");
  fs.mkdirSync(dis);
  fs.mkdirSync(o.konum.app);
  fs.symlinkSync(dis, path.join(o.konum.app, "mods"));
  assert.throws(() => o.calis(), /Symbolic links are not allowed/);
  assert.deepEqual(fs.readdirSync(dis), []);
  assert.equal(fs.existsSync(o.duzen), false);
});

test("kabuk sarmalayıcıları gerçek paketi geçici ortamda kurar ve kaldırır", { skip: process.platform === "win32" }, (t) => {
  const o = ortam(t);
  const bin = path.join(o.kok, "Geçici araçlar");
  const proje = path.join(o.kok, "Kokpit kaynak");
  fs.mkdirSync(bin);
  fs.mkdirSync(proje);
  for (const ad of ["kurulum", "paket"]) fs.cpSync(path.join(depo, ad), path.join(proje, ad), { recursive: true });
  const gizli = path.join(proje, "paket/mods/kokpit/.gizli");
  fs.mkdirSync(gizli);
  fs.writeFileSync(path.join(gizli, "dosya.js"), "gizli");
  fs.writeFileSync(path.join(gizli, "../.DS_Store"), "gizli");
  const herdr = path.join(o.env.HOME, ".local", "bin", "herdr-app");
  fs.mkdirSync(path.dirname(herdr), { recursive: true });
  fs.writeFileSync(herdr, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  const env = { ...o.env, PATH: [bin, path.dirname(process.execPath), "/usr/bin", "/bin"].join(path.delimiter) };
  const kos = (klasor, ad, ...args) => {
    const sonuc = spawnSync("/bin/sh", [path.join(klasor, "kurulum", ad), ...args], { env, encoding: "utf8" });
    assert.equal(sonuc.status, 0, sonuc.stderr);
    return sonuc.stdout;
  };
  assert.match(kos(proje, "kur.sh", "--deneme"), /Dry run · Will copy/);
  assert.equal(fs.existsSync(o.konum.app), false);
  const cikti = kos(proje, "kur.sh", "--claude-kota");
  assert.ok(cikti.includes(`'${herdr}' do layout.switch --name kokpit`));
  const kisayol = process.platform === "darwin" ? "Cmd+Shift+L" : "Ctrl+Shift+L";
  assert.ok(cikti.includes(`Open Herdr and press ${kisayol} to switch to the Kokpit layout.`));
  assert.equal(fs.existsSync(path.join(o.konum.app, "mods/kokpit/.gizli")), false);
  assert.equal(fs.existsSync(path.join(o.konum.app, "mods/kokpit/.DS_Store")), false);
  const yeni = path.join(o.kok, "Taşınmış kaynak");
  fs.renameSync(proje, yeni);
  const satir = spawnSync("/bin/sh", ["-c", o.ayarOku().statusLine.command], {
    env, input: '{"model":{"display_name":"Sonnet"}}', encoding: "utf8",
  });
  assert.equal(satir.status, 0, satir.stderr);
  assert.equal(satir.stdout.trim(), "Sonnet · Context —");
  kos(yeni, "kaldir.sh");
  assert.equal(fs.existsSync(o.betik), false);
  assert.equal(fs.existsSync(path.join(o.konum.app, "mods/kokpit")), false);
});

test("önceden etkin olan aynı adlı düzen kaldırırken yedeğinden geri gelir", (t) => {
  const o = ortam(t);
  fs.mkdirSync(path.dirname(o.duzen), { recursive: true });
  fs.writeFileSync(o.duzen, "eski Kokpit düzeni");
  o.herdr.sec("kokpit");
  o.calis();
  o.calis({ kaldir: true });
  assert.equal(o.herdr.duzenOku(), "kokpit");
  assert.equal(fs.readFileSync(o.duzen, "utf8"), "eski Kokpit düzeni");
});

test("Herdr araması PATH, yerel komut ve belgelenmiş uygulama konumlarını sıralar", () => {
  assert.deepEqual(herdrAdaylari({ PATH: "/gecici/bin", HOME: "/gecici/ev" }, "darwin"), [
    "/gecici/bin/herdr-app", "/gecici/ev/.local/bin/herdr-app",
    "/Applications/Herdr.app/Contents/MacOS/Herdr", "/gecici/ev/Applications/Herdr.app/Contents/MacOS/Herdr",
  ]);
  assert.deepEqual(herdrAdaylari({
    PATH: "C:\\Geçici\\Bin", USERPROFILE: "C:\\Geçici\\Ev", LOCALAPPDATA: "C:\\Geçici\\Local",
  }, "win32"), [
    "C:\\Geçici\\Bin\\herdr-app.exe", "C:\\Geçici\\Ev\\.local\\bin\\herdr-app.exe",
    "C:\\Geçici\\Local\\Programs\\herdr-app\\herdr-app.exe",
  ]);
});

test("Claude Node için PATH bağını çözüp sürüm dizinine sabitlemez", { skip: process.platform === "win32" }, (t) => {
  const o = ortam(t);
  const surumlu = path.join(o.kok, ".nvm/versions/node/v22.1.0/bin");
  const sabit = path.join(o.kok, "Sabit Bin");
  fs.mkdirSync(surumlu, { recursive: true });
  fs.mkdirSync(sabit);
  const node = path.join(surumlu, "node");
  fs.writeFileSync(node, "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  fs.symlinkSync(node, path.join(sabit, "node"));
  assert.equal(claudeNode({ PATH: sabit }), path.join(sabit, "node"));
  assert.equal(claudeNode({ PATH: surumlu }), "node");
});

test("Claude Node oturum yollarını atlar ve kalıcı shim yollarını korur", (t) => {
  const o = ortam(t);
  const ad = process.platform === "win32" ? "node.exe" : "node";
  function nodeOlustur(goreli) {
    const klasor = path.join(o.kok, goreli);
    fs.mkdirSync(klasor, { recursive: true });
    fs.writeFileSync(path.join(klasor, ad), "", { mode: 0o755 });
    return klasor;
  }
  const multishell = nodeOlustur("fnm_multishells/123_1760000000000/bin");
  assert.equal(claudeNode({ PATH: multishell }), "node");
  const ozel = nodeOlustur("özel oturum/bin");
  assert.equal(claudeNode({ PATH: ozel, FNM_MULTISHELL_PATH: path.dirname(ozel) }), "node");
  assert.equal(claudeNode({ PATH: ozel, XDG_RUNTIME_DIR: path.dirname(ozel) }), "node");
  for (const goreli of [".volta/bin", ".asdf/shims"]) {
    const kalici = nodeOlustur(goreli);
    assert.equal(claudeNode({ PATH: kalici }), path.join(kalici, ad));
  }
});

test("Herdr yokken kaldırılır, boş alt klasörler silinir ve kullanıcı dosyası kalır", (t) => {
  const o = ortam(t);
  o.calis();
  const mod = path.join(o.konum.app, "mods/kokpit");
  const kendi = path.join(mod, "kullanıcı.txt");
  fs.mkdirSync(path.join(mod, "boş", "alt"), { recursive: true });
  fs.writeFileSync(kendi, "kalır");
  calistir({ kaldir: true }, { konum: o.konum, paketKoku: o.paketKoku, herdr: null, yazdir() {} });
  assert.deepEqual(fs.readdirSync(mod), ["kullanıcı.txt"]);
  assert.equal(fs.readFileSync(kendi, "utf8"), "kalır");
  assert.equal(fs.existsSync(o.manifest), false);
});

test("yarım işlemde sonradan değişen dosya korunur, diğerleri geri alınır ve kayıt arşivlenir", (t) => {
  const o = ortam(t);
  const mod = path.join(o.konum.app, "mods/kokpit/mod.json");
  fs.mkdirSync(path.dirname(o.duzen), { recursive: true });
  fs.mkdirSync(path.dirname(mod), { recursive: true });
  fs.writeFileSync(o.duzen, "önceki düzen");
  fs.writeFileSync(mod, "önceki mod");
  const sonuc = spawnSync(process.execPath, ["--input-type=module", "-e", `
    import { calistir } from ${JSON.stringify(kurulum.href)};
    calistir({ kota: true }, {
      paketKoku: ${JSON.stringify(o.paketKoku)},
      herdr: { duzenOku: () => "main", sec: () => process.exit(71) },
      yazdir() {},
    });
  `], { env: o.env, encoding: "utf8" });
  assert.equal(sonuc.status, 71, sonuc.stderr);
  const kurulumKaydi = o.kayitOku();
  fs.writeFileSync(o.duzen, "sonradan değişti");
  o.calis();
  assert.equal(fs.readFileSync(o.duzen, "utf8"), "sonradan değişti");
  assert.equal(fs.readFileSync(mod, "utf8"), "önceki mod");
  for (const [ad, onceki] of [[duzenDosyasi, "önceki düzen"], ["mods/kokpit/mod.json", "önceki mod"]]) {
    const yedek = path.join(o.konum.app, kurulumKaydi.dosyalar[ad].yedek);
    assert.equal(fs.readFileSync(yedek, "utf8"), onceki);
    assert.ok(o.cikti.includes(`Operation backup kept: ${yedek}`));
  }
  assert.equal(fs.existsSync(o.betik), false);
  assert.equal(fs.existsSync(o.manifest), false);
  assert.equal(fs.existsSync(o.konum.claude), false);
  const loglar = fs.readdirSync(o.konum.app);
  assert.equal(loglar.includes(".kokpit-islem.json"), false);
  assert.ok(loglar.some((ad) => /^\.kokpit-islem-\d{8}T\d{9}Z-.*\.json$/.test(ad)));
  assert.match(o.cikti.join("\n"), /The file changed later/);
  o.calis({ kaldir: true });
  assert.match(o.cikti.at(-1), /No Kokpit installation/);
});

test("Claude komutu önceki değere döner ve sonradan eklenen alanlar kalır", (t) => {
  const o = ortam(t);
  const eski = { type: "command", command: `node "${path.join(depo, "paket/mods/kokpit/araclar/claude-durum.mjs")}"` };
  o.ayarYaz(JSON.stringify({ statusLine: eski }));
  o.calis({ kota: true });
  const ayar = o.ayarOku();
  ayar.statusLine.padding = 3;
  o.ayarYaz(JSON.stringify(ayar));
  o.calis({ kaldir: true });
  assert.deepEqual(o.ayarOku(), { statusLine: { ...eski, padding: 3 } });
});

test("kaldırmada bozuk veya okunamayan Claude ayarı için betik ve kayıt saklanır", (t) => {
  for (const klasorMu of [false, true]) {
    const o = ortam(t);
    o.calis({ kota: true });
    const onceki = fs.readFileSync(o.konum.claude);
    if (klasorMu) {
      fs.unlinkSync(o.konum.claude);
      fs.mkdirSync(o.konum.claude);
    } else o.ayarYaz("{bozuk");
    o.calis({ kaldir: true });
    assert.equal(fs.existsSync(o.duzen), false);
    assert.equal(fs.existsSync(o.betik), true);
    assert.ok(o.kayitOku().claude);
    assert.match(o.cikti.join("\n"), /Open the Claude settings yourself/);
    if (klasorMu) fs.rmdirSync(o.konum.claude);
    o.ayarYaz(onceki);
    o.calis({ kaldir: true });
    assert.equal(fs.existsSync(o.betik), false);
    assert.equal(fs.existsSync(o.manifest), false);
  }
});

test("yeni bozuk kilit elle kaldırma yolu gösterir, eski boş ve bozuk kilit devralınır", (t) => {
  const o = ortam(t);
  fs.mkdirSync(o.konum.app);
  const kilit = path.join(o.konum.app, ".kokpit-kurulum.lock");
  for (const icerik of ["", "bozuk", String(process.pid)]) {
    fs.writeFileSync(kilit, icerik);
    assert.throws(() => o.calis(), (hata) => hata.message.includes(kilit) && hata.message.includes("delete this file"));
  }
  for (const icerik of ["", "bozuk"]) {
    fs.writeFileSync(kilit, icerik);
    const eski = new Date(Date.now() - 11 * 60_000);
    fs.utimesSync(kilit, eski, eski);
    o.calis();
    assert.equal(fs.existsSync(kilit), false);
  }
});

test("mod tuşları mevcut tuşları ezmez ve kaldırma yalnızca kurucunun eklediklerini siler", (t) => {
  const o = ortam(t);
  fs.mkdirSync(o.konum.app);
  const yol = path.join(o.konum.app, "keys.json");
  const ayarlar = {
    global: { "CMD-K": "app.palette" },
    "layout:kokpit": { "ctrl-h": "app.help" },
    "mod:kokpit": { "ctrl-k": "terminal" },
  };
  fs.writeFileSync(yol, JSON.stringify(ayarlar));
  o.calis({ deneme: true });
  assert.deepEqual(JSON.parse(fs.readFileSync(yol)), ayarlar);
  o.calis();
  assert.match(o.cikti.join("\n"), /Existing keybinding kept: layout:kokpit \/ cmd-k/);
  const kurulu = JSON.parse(fs.readFileSync(yol));
  assert.deepEqual(kurulu, {
    ...ayarlar, "layout:kokpit": { ...ayarlar["layout:kokpit"], "ctrl-shift-k": "kokpit.ara" },
  });
  kurulu["layout:kokpit"]["ctrl-shift-k"] = "app.palette";
  kurulu.global["ctrl-p"] = "app.help";
  fs.writeFileSync(yol, JSON.stringify(kurulu));
  o.calis({ kaldir: true });
  assert.deepEqual(JSON.parse(fs.readFileSync(yol)), kurulu);

  // Var olan eşdeğer bir tuş kurucunun mülkiyetine geçmez.
  const iki = ortam(t);
  fs.mkdirSync(iki.konum.app);
  const ikiYol = path.join(iki.konum.app, "keys.json");
  const once = { "layout:kokpit": { "cmd-k": "kokpit.ara" } };
  fs.writeFileSync(ikiYol, JSON.stringify(once));
  iki.calis();
  iki.calis();
  iki.calis({ kaldir: true });
  assert.deepEqual(JSON.parse(fs.readFileSync(ikiYol)), once);
});

test("Herdr tuş dosyasını oluşturana kadar Kokpit kısayolu ertelenir", (t) => {
  const o = ortam(t);
  const yol = path.join(o.konum.app, "keys.json");
  for (const deneme of [true, false]) {
    o.cikti.length = 0;
    o.calis({ deneme });
    assert.equal(fs.existsSync(yol), false);
    assert.match(o.cikti.join("\n"), /Open Herdr once and run setup again\. There is no search shortcut for now\./);
  }
  assert.equal(o.kayitOku().tuslar, undefined);
  assert.equal(fs.existsSync(o.duzen), true);

  const global = { "ctrl-shift-t": "tab.new" };
  fs.writeFileSync(yol, JSON.stringify({ global }));
  o.calis();
  const ayarlar = JSON.parse(fs.readFileSync(yol, "utf8"));
  assert.deepEqual(ayarlar.global, global);
  assert.equal(ayarlar["layout:kokpit"]["cmd-k"], "kokpit.ara");
});

test("kaldırma eski kurucunun oluşturduğu tuş dosyasını siler", (t) => {
  const o = ortam(t);
  const yol = path.join(o.konum.app, "keys.json");
  o.calis();
  const bolum = "layout:kokpit";
  const tus = "cmd-k";
  const deger = "kokpit.ara";
  fs.writeFileSync(yol, JSON.stringify({ [bolum]: { [tus]: deger } }));
  const kayit = o.kayitOku();
  kayit.tuslar = {
    eklenen: [{ bolum, tus, deger }], yeniBolumler: [bolum], dosyaVardi: false,
  };
  fs.writeFileSync(o.manifest, JSON.stringify(kayit));

  o.calis({ kaldir: true });
  assert.equal(fs.existsSync(yol), false);
});

test("paket özeti kurulumla yazılır, paketle değişir ve kaldırmada silinir", (t) => {
  const o = ortam(t);
  const isaret = path.join(o.konum.app, "mods/kokpit/paket-ozeti.txt");
  const beklenen = () => createHash("sha256").update(fs.readFileSync(path.join(o.paketKoku, duzenDosyasi))).digest("hex") + "\n";
  o.calis();
  assert.equal(fs.readFileSync(isaret, "utf8"), beklenen());
  fs.writeFileSync(path.join(o.paketKoku, duzenDosyasi), '{"id":"root","type":"row","title":"Yeni"}\n');
  o.calis();
  assert.equal(fs.readFileSync(isaret, "utf8"), beklenen());
  o.calis({ kaldir: true });
  assert.equal(fs.existsSync(isaret), false);
});
