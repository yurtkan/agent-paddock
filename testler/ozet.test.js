import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  ajanTablosu, baglisizAjanlar, bekleme, bekleyenListesi, commitYok, GIT_DURUM, GIT_LOG, gitCoz, gitHatasi, gitKomutu, gitTemizle,
  depoVar, programAraci, semaSatirlari, tumAjanlar, yazanDagilimi,
} from "../paket/mods/agent-paddock/cekirdek/ozet.js";
import { dilAyarla } from "../paket/mods/agent-paddock/cekirdek/dil.js";

dilAyarla("tr");

const ajan = (address, key, status) => ({ address, program: { key }, status });
const kayit = (no, alanlar) => ({ yol: "/p", gorev: { no, asama: "yapiliyor", yazan: null, yazanAjan: null, denetleyenAjan: null, soru: null, oncekiAsama: null, ...alanlar } });

const yerinde = (address, space, ek) => ({ address, space, program: { key: "claude" }, status: "working", ...ek });
const spaceler = new Map([["/p", ["s1"]], ["/q", ["s2"]]]);

test("soruyu soran ajan ikinci kart almaz, aynı ajanın iki sorusu iki karttır", () => {
  const kayitlar = [
    kayit(1, { yazanAjan: "t1", soru: { zaman: 2 } }),
    kayit(2, { yazanAjan: "t2", denetleyenAjan: "t3", oncekiAsama: "denetim", soru: { zaman: 1, ajan: "t3" } }),
    kayit(3, { yazanAjan: "t9", soru: { zaman: 3, ajan: "t1" } }),
    kayit(4, { yazanAjan: "t5", soru: { zaman: 4, ajan: null } }),
  ];
  const ajanlar = ["t1", "t2", "t3"].map((a) => yerinde(a, "s1", { status: "blocked" }))
    .concat(yerinde("t5", "s2", { status: "blocked" }));
  const liste = bekleyenListesi(kayitlar, ajanlar, spaceler);
  // t5 başka projenin terminali: /p panosundaki soru onun kartını gizlemez.
  assert.deepEqual(liste.map((b) => (b.tur === "soru" ? `T-${b.gorev.no}` : b.ajan.address)), ["T-2", "T-1", "T-3", "T-4", "t2", "t5"]);
});

test("bölmesiz alt ajanlar parent zinciriyle bulunur, adres bir kez geçer", () => {
  const terminal = (address, parent, ek) => ({ address, parent, state: "live", status: "working", ...ek });
  const liste = tumAjanlar([yerinde("t1", "s1")], [
    terminal("t1", null), terminal("t2", "t1", { status: "blocked" }), terminal("t3", "t2"),
    terminal("t4", "t1", { state: "finished" }), terminal("t5", "t1", { status: null }), terminal("t6", "yok"),
    terminal("t7", "kabuk"), terminal("t8", "t9"), terminal("t9", "t8"),
  ], new Map([["kabuk", "s2"]]));
  assert.deepEqual(liste.map((a) => [a.address, a.space, a.ac]), [
    ["t1", "s1", "t1"], ["t2", "s1", "t1"], ["t3", "s1", "t1"], ["t7", "s2", "kabuk"],
  ]);
});

test("şema yalnızca görevin projesindeki ajanı bağlar; yönetici bağlı olmayanlarda çıkmaz", () => {
  const ajanlar = [yerinde("m", "s1"), yerinde("y", "s1", { parent: "m" }), yerinde("z", "s2", { parent: "m" }), yerinde("b", "s1")];
  const satirlar = semaSatirlari([kayit(1, { yazanAjan: "y", denetleyenAjan: "z" }), kayit(2, { yazanAjan: "z" })], ajanlar, spaceler);
  assert.deepEqual(satirlar.map((s) => [s.yazan?.address, s.denetleyen?.address, s.yonetici?.address]),
    [["y", undefined, "m"], [undefined, undefined, undefined]]);
  assert.deepEqual(baglisizAjanlar(satirlar, ajanlar).map((a) => a.address), ["z", "b"]);
});

test("bekleme süresi bir dakikanın altında az önce", () => {
  assert.equal(bekleme(20_000), "az önce");
  assert.equal(bekleme(4 * 60_000), "4 dk bekliyor");
});

test("git komutları klasörle sınırlı, .herdr sayılmaz, commit yok ayrı", (t) => {
  const kok = mkdtempSync(join(tmpdir(), "ozet-"));
  t.after(() => rmSync(kok, { recursive: true, force: true }));
  const alt = join(kok, "alt");
  mkdirSync(join(alt, ".herdr"), { recursive: true });
  const git = (cwd, args) => spawnSync("git", ["--no-optional-locks", "-C", cwd, "-c", "user.name=t", "-c", "user.email=t@t", ...args], { encoding: "utf8" });
  assert.equal(gitHatasi(git(kok, GIT_DURUM).stderr), null);
  git(kok, ["init", "-q"]);
  writeFileSync(join(alt, "a"), "a");
  writeFileSync(join(alt, ".herdr", "pano.json"), "{}");
  writeFileSync(join(kok, "disarida"), "x");
  const once = git(alt, GIT_DURUM).stdout;
  assert.equal(commitYok(once), true);
  assert.equal(gitCoz(once, "").degisen, 1);
  git(kok, ["add", "disarida"]);
  git(kok, ["commit", "-qm", "dis"]);
  const sonra = git(alt, GIT_DURUM).stdout;
  assert.equal(commitYok(sonra), false);
  assert.equal(gitCoz(sonra, git(alt, GIT_LOG).stdout).commit, null);
  assert.deepEqual(gitHatasi("fatal: detected dubious ownership"), { hata: true });
});

test("listeden çıkan projenin git önbelleği, komutu bitince silinir", () => {
  const onbellek = new Map([["/a", {}], ["/b", { okunuyor: true }], ["/c", {}]]);
  gitTemizle(onbellek, ["/c"]);
  assert.deepEqual([...onbellek.keys()], ["/b", "/c"]);
  onbellek.get("/b").okunuyor = false;
  gitTemizle(onbellek, ["/c"]);
  assert.deepEqual([...onbellek.keys()], ["/c"]);
});

test("ajanlar araç ve duruma göre sınıflanır", () => {
  assert.equal(programAraci({ key: "antigravity" }), "agy");
  assert.equal(programAraci(null), null);
  const tablo = ajanTablosu([ajan("t1", "claude", "working"), ajan("t2", "codex", "blocked")]);
  assert.deepEqual(tablo.map((s) => s.arac), ["claude", "codex", "agy"]);
  assert.equal(tablo[0].hucreler.working[0].address, "t1");
  assert.equal(tablo[1].hucreler.blocked[0].address, "t2");
  assert.equal(ajanTablosu([ajan("t9", "aider", "idle")]).at(-1).arac, "diger");
});

test("dağılım yalnızca açık görevlere bakar", () => {
  const kayitlar = [
    kayit(1, { yazan: { arac: "claude" }, yazanAjan: "t1" }),
    kayit(2, { yazan: { arac: "claude" } }),
    kayit(3, { yazan: { arac: "codex" } }),
    kayit(4, { yazan: { arac: "agy" }, asama: "bitti", yazanAjan: "t2" }),
    kayit(5, {}),
  ];
  assert.deepEqual(yazanDagilimi(kayitlar), [{ arac: "claude", sayi: 2, oran: 2 / 3 }, { arac: "codex", sayi: 1, oran: 1 / 3 }]);
  assert.deepEqual(yazanDagilimi([]), []);
});

test("git çıktısı dal, değişen dosya ve son commit verir", () => {
  assert.deepEqual(gitCoz("## main...origin/main [ahead 1]\n M a.js\n?? b.js\n", "1700000000\tSayfa: a\tb\n"),
    { dal: "main", degisen: 2, commit: { zaman: 1700000000000, ileti: "Sayfa: a\tb" } });
  assert.deepEqual(gitCoz("## No commits yet on deneme\n", ""), { dal: "deneme", degisen: 0, commit: null });
  assert.equal(gitCoz("## HEAD (no branch)\n", "").dal, null);
});

test("git yerel ayarı sabitlenerek çağrılır; bulunamayan git satırı gizler", () => {
  assert.deepEqual(gitKomutu("macos", ["log"]), ["env", ["LC_ALL=C", "LANGUAGE=C", "git", "log"]]);
  assert.deepEqual(gitKomutu("windows", ["log"]), ["git", ["log"]]);
  assert.equal(gitHatasi("env: git: No such file or directory", 127), null);
});

test("depo, üst klasörlerdeki .git ile anlaşılır; okunamayan .git de depodur", async () => {
  const oku = (dosyalar) => async (p) => {
    if (dosyalar[p] === Error) throw new Error("okunamadı");
    return dosyalar[p] ?? null;
  };
  assert.equal(await depoVar("C:\\a\\b", oku({})), false);
  // Sondaki ayraç yok sayılır; sürücü köküne kadar çıkılır.
  assert.equal(await depoVar("C:\\a\\b\\", oku({ "C:/.git/HEAD": "ref" })), true);
  assert.equal(await depoVar("/a/b", oku({ "/a/.git": "gitdir: x" })), true);
  assert.equal(await depoVar("/a/b", oku({ "/a/b/.git/HEAD": Error })), true);
});
