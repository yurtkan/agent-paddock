import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ara, bildirimGizli, bildirimYerlesimi, sonSecim, soruKimligi } from "../paket/mods/agent-paddock/cekirdek/hiz.js";
import { ajanArgv, ayarlariCoz, gorevVarsayilanlari } from "../paket/mods/agent-paddock/cekirdek/ayarlar.js";
import { devamRolleri, oturumKaydi, oturumSecenArgv, panoDurumu, surdurmeArgv } from "../paket/mods/agent-paddock/cekirdek/devam.js";
import { tuslariBirlestir } from "../paket/mods/agent-paddock/cekirdek/tuslar.js";
import { dilAyarla } from "../paket/mods/agent-paddock/cekirdek/dil.js";

dilAyarla("tr");

const UUID = "6743832a-88e1-4094-9178-b968ac2d52c9";

test("Türkçe arama dört I biçimini, aksanları ve görev numarası eş adlarını eşler", () => {
  const gorev = { ad: "T-12 ÇIKIŞ İncele", alt: "Görev · Ölçüm", es: "T12 T 12" };
  const ajan = { ad: "Işık", alt: "Ajan" };
  const liste = [gorev, ajan];
  assert.deepEqual(ara(liste, "  t12 çıkış İNCELE OLCUM"), [gorev]);
  assert.deepEqual(ara(liste, "işik"), [ajan]);
  assert.deepEqual(ara(liste, "T-12 ısık"), []);
  assert.deepEqual(ara(liste, ""), liste);
});

test("ilgili ekran bildirimi gizler, farklı proje ile terminaldeki başka ajan gizlemez", () => {
  const hedef = { yol: "/bir", adres: "t2" };
  assert.equal(bildirimGizli("genel", "/iki", hedef), true);
  assert.equal(bildirimGizli("gorevler", "/bir", hedef), true);
  assert.equal(bildirimGizli("ofis", null, hedef), true);
  assert.equal(bildirimGizli("gorevler", "/iki", hedef), false);
  assert.equal(bildirimGizli("terminal", "/bir", hedef, "t1"), false);
  assert.equal(bildirimGizli("terminal", "/bir", hedef, "t2"), true);
  const gorev = { no: 1, soru: { zaman: 1234, metin: "Devam mı?" } };
  assert.notEqual(soruKimligi("/bir", gorev), soruKimligi("/iki", gorev));
  assert.notEqual(soruKimligi("/bir", gorev), soruKimligi("/bir", { ...gorev, soru: { ...gorev.soru, zaman: 1235 } }));
});

test("bildirim genişliğini sınırlar ve içeriği sağ alt kenardan 12 px içeri alır", () => {
  assert.deepEqual(bildirimYerlesimi({ width: 1100, height: 700 }, 1, 140),
    { width: 400, azamiBoy: 676, at: { x: 688, y: 548 } });
  assert.deepEqual(bildirimYerlesimi({ width: 360, height: 320 }, 1, 510),
    { width: 336, azamiBoy: 296, at: { x: 12, y: 12 } });
  assert.deepEqual(bildirimYerlesimi({ width: 1200, height: 900 }, 1.5, 200).at, { x: 582, y: 582 });
  assert.equal(bildirimYerlesimi({ width: 24, height: 120 }, 1, 20), null);
});

test("son ekran korunur, kapanmış proje tüm projelere döner", () => {
  const ekranlar = ["genel", "ofis"];
  assert.deepEqual(sonSecim("ofis", "/proje", ekranlar, true), { ekran: "ofis", yol: "/proje" });
  assert.deepEqual(sonSecim("ofis", "/proje", ekranlar, false), { ekran: "ofis", yol: null });
  assert.deepEqual(sonSecim("eski", null, ekranlar, false), { ekran: "genel", yol: null });
});

test("ayar şeması komut, bayrak ve model adı dışındaki girdileri reddeder", () => {
  const a = ayarlariCoz('{"yazan":{"arac":"agy","model":"gemini-3.1-pro"},"talimat":"  Test çalıştır.  "}');
  assert.equal(a.talimat, "  Test çalıştır.  ");
  assert.equal(gorevVarsayilanlari(a).denetleyen.arac, "codex");
  assert.deepEqual(ajanArgv(["agy"], "agy", a.yazan.model), ["agy", "--model", "gemini-3.1-pro"]);
  for (const metin of [
    '{"argv":["sh"]}', '{"yazan":{"arac":"sh","model":"x"}}',
    '{"yazan":{"arac":"codex","model":"--enable"}}', '{"yazan":{"arac":"agy","model":"x y"}}',
    '{"yazan":{"arac":"agy","model":"x/y"}}', '{"denetleyen":{"arac":"claude","model":"x","bayrak":"-p"}}',
    '{"talimat":[]}', 'null', '{',
  ]) assert.throws(() => ayarlariCoz(metin));
  assert.deepEqual(ayarlariCoz(null), {});
});

test("talimat görünmez Unicode ve kontrol karakterlerini reddeder, metni olduğu gibi korur", () => {
  const metin = "  Ölçütleri doğrula.\r\n\tYeni satır 😀\n";
  assert.equal(ayarlariCoz(JSON.stringify({ talimat: metin })).talimat, metin);
  assert.equal(ayarlariCoz(JSON.stringify({ talimat: " \t\n " })).talimat, "");
  for (const karakter of ["\u0000", "\u000b", "\u001b", "\u007f", "\u0085", "\u009f", "\u202e",
    "\u200d", "\ufeff", "\ue000", "\u{f0000}", "\ud800", "\udfff", "\u0378", "\u{10ffff}"]) {
    assert.throws(() => ayarlariCoz(JSON.stringify({ talimat: `önce${karakter}sonra` })), /düz metin/);
  }
});

test("talimat varsayılan görünmezleri ve Unicode ayraçlarını reddeder, tekil FE0F kabul eder", () => {
  const ayar = (talimat) => ayarlariCoz(JSON.stringify({ talimat }));
  for (const karakter of ["\u{e0100}", "\u{e01ef}", "\u034f", "\u115f", "\u3164", "\u180b", "\u2028", "\u2029", "\ufe0f\ufe0f"]) {
    assert.throws(() => ayar(`önce${karakter}sonra`), /düz metin/);
  }
  const talimat = "⚙️ Ayarları kaydet. ☀️";
  assert.equal(ayar(talimat).talimat, talimat);
});

test("sürdürme doğru rol, araç, adres ve doğrulanmış oturum kimliğini kullanır", () => {
  const gorev = { no: 2, asama: "denetim", yazan: { arac: "claude" }, yazanAjan: "t1",
    denetleyen: { arac: "codex" }, denetleyenAjan: "t3", bagimli: [1], olcut: [{ ad: "Testler geçti", tamam: true }],
    yazanOturum: { adres: "t1", arac: "claude", kimlik: UUID } };
  assert.deepEqual(devamRolleri(gorev, (a) => a === "t1"), ["denetleyen"]);
  assert.deepEqual(devamRolleri({ ...gorev, asama: "bitti" }, () => false), []);
  assert.equal(oturumKaydi(gorev, "yazan"), UUID);
  assert.equal(oturumKaydi({ ...gorev, yazanAjan: "t2" }, "yazan"), null);
  assert.deepEqual(surdurmeArgv(["claude"], "claude", UUID), ["claude", "--resume", UUID]);
  assert.deepEqual(surdurmeArgv(["codex", "-m", "gpt"], "codex", UUID), ["codex", "resume", "-m", "gpt", UUID]);
  assert.deepEqual(surdurmeArgv(["agy"], "agy", UUID), ["agy", "--conversation", UUID]);
  assert.equal(surdurmeArgv(["codex"], "codex", "--last"), null);
  assert.equal(oturumSecenArgv(["agy", "--conversation=" + UUID], "agy"), true);
  assert.equal(oturumSecenArgv(["codex", "resume"], "codex"), true);
  assert.equal(oturumSecenArgv(["claude", "--model", "sonnet"], "claude"), false);
  assert.equal(oturumSecenArgv(["codex", "-c", "sandbox_mode=workspace-write"], "codex"), false);
  assert.match(panoDurumu(gorev, { gorevler: [{ no: 1, ad: "Ön iş", asama: "bitti" }] }, "tr"),
    /denetim\n- \[x\] Testler geçti\nBağımlılık T-1: Ön iş \(bitti\)/);
});

test("paket tuşları global ve terminal eşlemelerini gölgelemez", () => {
  const mevcut = { global: { "cmd-k": "app.palette" }, terminal: { "ctrl-k": "terminal" } };
  const { sonuc, atlanan } = tuslariBirlestir(mevcut, {
    "layout:agent-paddock": { "cmd-k": "agent-paddock.ara", "ctrl-shift-k": "agent-paddock.ara" },
    "mod:agent-paddock": { "ctrl-k": "agent-paddock.ara" },
  });
  assert.deepEqual(sonuc.global, mevcut.global);
  assert.deepEqual(sonuc.terminal, mevcut.terminal);
  assert.deepEqual(sonuc["layout:agent-paddock"], { "ctrl-shift-k": "agent-paddock.ara" });
  assert.equal(atlanan.length, 2);
});

const pano = fileURLToPath(new URL("../paket/mods/agent-paddock/araclar/pano.mjs", import.meta.url));
test("ayar yazımı eski metni karşılaştırır, bozuk dosyayı ve sembolik bağı korur", (t) => {
  const yol = mkdtempSync(join(tmpdir(), "agent-paddock-p7-"));
  t.after(() => rmSync(yol, { recursive: true, force: true }));
  const dosya = join(yol, ".herdr", "ayarlar.json");
  const ayarlar = { talimat: "Ölçütleri doğrula." };
  const yaz = (onceki) => execFileSync(process.execPath, [pano, "--proje", yol, "ayar-yaz",
    JSON.stringify({ ayarlar, onceki })], { stdio: "pipe" });
  yaz(null);
  assert.deepEqual(JSON.parse(readFileSync(dosya, "utf8")), ayarlar);
  assert.throws(() => yaz(null), /settings changed/);
  writeFileSync(dosya, "{");
  assert.throws(() => yaz("{"), /Invalid JSON/);
  assert.equal(readFileSync(dosya, "utf8"), "{");
  const hedef = join(yol, "hedef");
  mkdirSync(hedef);
  rmSync(dosya);
  symlinkSync(hedef, dosya, "junction");
  assert.throws(() => yaz(null), /symbolic links/);
});

test("oturum kimliğini yalnızca göreve bağlı terminal kaydeder", (t) => {
  const yol = mkdtempSync(join(tmpdir(), "agent-paddock-p7-"));
  t.after(() => rmSync(yol, { recursive: true, force: true }));
  const komut = (adres, ...args) => execFileSync(process.execPath, [pano, "--proje", yol, ...args],
    { encoding: "utf8", stdio: "pipe", env: { ...process.env, HC_TERMINAL_ID: adres } });
  komut("t2", "ekle", "Devam görevi", "--yazan", "claude:sonnet");
  komut("t2", "bagla", "1", "yazan");
  assert.throws(() => komut("t9", "oturum", "1", "yazan", UUID), /agent linked/);
  komut("t2", "oturum", "1", "yazan", UUID);
  assert.equal(oturumKaydi(JSON.parse(komut("t2", "liste", "--json")).gorevler[0], "yazan"), UUID);
});
