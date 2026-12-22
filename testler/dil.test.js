import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dil, dilAyarla, m, mDil } from "../paket/mods/agent-paddock/cekirdek/dil.js";
import genel from "../paket/mods/agent-paddock/cekirdek/dil/genel-en.js";
import ekran from "../paket/mods/agent-paddock/cekirdek/dil/ekran-en.js";
import { ayarlariDogrula } from "../paket/mods/agent-paddock/cekirdek/ayarlar.js";
import { panoDurumu } from "../paket/mods/agent-paddock/cekirdek/devam.js";
import { gorevMetni } from "../paket/mods/agent-paddock/cekirdek/gorev-metni.js";
import { onayBekliyor } from "../paket/mods/agent-paddock/cekirdek/gorev-durum.js";

const kok = fileURLToPath(new URL("../paket/mods/agent-paddock/", import.meta.url));
const dosyalar = readdirSync(kok, { recursive: true }).map((d) => d.replaceAll("\\", "/"))
  .filter((d) => /\.m?js$/.test(d) && !d.startsWith("cekirdek/dil"));

// Dizgeleri ve yorumları koddan ayırır. Şablonun sabit kısmı bir dizge, ${...} içi koddur.
const KACIS = { n: "\n", t: "\t", r: "\r" };
function coz(kaynak) {
  const dizgeler = [];
  let i = 0;
  const kacis = () => { const k = kaynak[++i]; i++; return KACIS[k] ?? k; };
  function kod(kapanis) {
    let cikti = "";
    for (let derinlik = 0; i < kaynak.length;) {
      const c = kaynak[i];
      if (kapanis && c === "}" && !derinlik) { i++; return cikti; }
      if (c === "/" && kaynak[i + 1] === "/") { while (i < kaynak.length && kaynak[i] !== "\n") i++; continue; }
      if (c === "/" && kaynak[i + 1] === "*") { i = kaynak.indexOf("*/", i) + 2; continue; }
      if (c === "/" && /(^|[(,=:[!&|?{};]|return|=>)\s*$/.test(cikti)) {
        for (let sinif = false; ++i < kaynak.length && (sinif || kaynak[i] !== "/");) {
          if (kaynak[i] === "\\") i++;
          else if (kaynak[i] === "[") sinif = true;
          else if (kaynak[i] === "]") sinif = false;
        }
        i++;
        cikti += "0";
        continue;
      }
      if (c === '"' || c === "'" || c === "`") {
        const no = dizgeler.push("") - 1;
        let metin = "";
        for (i++; i < kaynak.length && kaynak[i] !== c;) {
          if (kaynak[i] === "\\") metin += kacis();
          else if (c === "`" && kaynak.startsWith("${", i)) { i += 2; cikti += kod(true); }
          else metin += kaynak[i++];
        }
        i++;
        dizgeler[no] = metin;
        cikti += `§${no}§`;
        continue;
      }
      derinlik += c === "{" ? 1 : c === "}" ? -1 : 0;
      cikti += c;
      i++;
    }
    return cikti;
  }
  return { kod: kod(false), dizgeler };
}

/** m(...) ve mDil(...) çağrılarının içindeki dizge sıraları. */
function cagriIci(kod) {
  const icinde = new Set();
  const anahtarlar = new Set();
  for (const x of kod.matchAll(/(?<![\w.])m(Dil)?\(/g)) {
    let i = x.index + x[0].length;
    const bas = i;
    for (let derinlik = 1; i < kod.length && derinlik; i++) derinlik += kod[i] === "(" ? 1 : kod[i] === ")" ? -1 : 0;
    const ic = kod.slice(bas, i - 1);
    for (const y of ic.matchAll(/§(\d+)§/g)) icinde.add(Number(y[1]));
    // m("a") / m(k ? "a" : "b") / mDil(dil, "a")
    const govde = (x[1] ? ic.replace(/^[^,]+,/, "") : ic).split(/,\s*\{/)[0];
    for (const y of govde.matchAll(/(?:^|[?:]|\?\?)\s*§(\d+)§/g)) anahtarlar.add(Number(y[1]));
  }
  return { icinde, anahtarlar };
}

const kaynaklar = dosyalar.map((dosya) => {
  const { kod, dizgeler } = coz(readFileSync(kok + dosya, "utf8"));
  return { dosya, dizgeler, ...cagriIci(kod) };
});
const sozluk = { ...genel, ...ekran };
const yerler = (metin) => [...new Set(metin.match(/\{\w+\}/g) ?? [])].sort();

test("koddaki bütün m() anahtarları sözlükte var", () => {
  const eksik = kaynaklar.flatMap(({ dosya, dizgeler, anahtarlar }) =>
    [...anahtarlar].map((i) => dizgeler[i]).filter((k) => !Object.hasOwn(sozluk, k)).map((k) => `${dosya}: ${k}`));
  assert.deepEqual(eksik, []);
});

test("sözlükte fazlalık ve iki dosyada aynı anahtar yok", () => {
  const koddakiler = new Set(kaynaklar.flatMap(({ dizgeler }) => dizgeler));
  assert.deepEqual(Object.keys(sozluk).filter((k) => !koddakiler.has(k)), []);
  assert.deepEqual(Object.keys(genel).filter((k) => Object.hasOwn(ekran, k)), []);
});

test("yer tutucular iki dilde eşleşir", () => {
  for (const [anahtar, karsilik] of Object.entries(sozluk)) {
    for (const metin of typeof karsilik === "string" ? [karsilik] : [karsilik.one, karsilik.other]) {
      const beklenen = yerler(anahtar);
      // Türkçe ek İngilizcede kullanılmaz.
      assert.deepEqual(yerler(metin), beklenen.filter((y) => y !== "{ek}"), anahtar);
    }
  }
});

test("ekranlar ve ortak içinde m() dışında Türkçe görünen metin yok", () => {
  // "varsayılan" model kimliğidir; dil adı kendi dilinde yazılır; sondaki ara.js eşleşme sözcüğüdür (görünmez). Sabit listeler sözlükte durur ve çizerken çevrilir.
  const serbest = new Set(["Türkçe", "Language / Dil", "varsayılan", "Proje ayarları "]);
  const kalan = kaynaklar.filter(({ dosya }) => /^(ekranlar|ortak)\//.test(dosya)).flatMap(({ dosya, dizgeler, icinde }) =>
    dizgeler.flatMap((metin, i) => {
      return !icinde.has(i) && /[çğışöüÇĞİŞÖÜ]/.test(metin) && !serbest.has(metin) && !Object.hasOwn(sozluk, metin)
        ? [`${dosya}: ${metin}`] : [];
    }));
  assert.deepEqual(kalan, []);
});

test("varsayılan İngilizce, tr anahtarın kendisi, sayı biçimi seçilir", (t) => {
  t.after(() => dilAyarla("en"));
  assert.equal(dil(), "en");
  dilAyarla("bozuk");
  assert.equal(m("{sa} sa {dk} dk", { sa: 2, dk: 51 }), "2h 51m");
  assert.equal(m("%{n}", { n: 62 }), "62%");
  assert.match(m("{n} yardımcı ajan da kapanır.", { n: 1 }), /agent will/);
  assert.match(m("{n} yardımcı ajan da kapanır.", { n: 2 }), /agents will/);
  assert.equal(m("ayar|Açık"), "On");
  dilAyarla("tr");
  assert.equal(m("%{n}", { n: 62 }), "%62");
  assert.equal(m("ayar|Açık"), "Açık");
});

test("ajana giden metin arayüz dilinden bağımsız, proje dilindedir", (t) => {
  t.after(() => dilAyarla("en"));
  const gorev = { asama: "denetim", olcut: [], bagimli: [], soru: null };
  dilAyarla("tr");
  assert.match(panoDurumu(gorev, { gorevler: [] }, "en"), /^Latest state on the board:\nStage: denetim$/);
  assert.match(panoDurumu(gorev, { gorevler: [] }), /^Latest state/);
  assert.equal(mDil("en", "Kurallar:"), "Rules:");
  dilAyarla("en");
  assert.match(panoDurumu(gorev, { gorevler: [] }, "tr"), /^Panodaki son durum:\nAşama: denetim$/);
});

test("proje ayarında dil: eksik geçerli, bozuk değer reddedilir", () => {
  assert.deepEqual(ayarlariDogrula({}), {});
  assert.deepEqual(ayarlariDogrula({ dil: "tr" }), { dil: "tr" });
  assert.throws(() => ayarlariDogrula({ dil: "de" }), /Agent language/);
});

test("Onayla ve Approve seçenekleri iş onayıdır; soru.onay önceliklidir", () => {
  const gorev = (secenekler, onay) => ({ asama: "bekliyor", oncekiAsama: "denetim", soru: { secenekler, onay } });
  assert.equal(onayBekliyor(gorev(["Onayla"])), true);
  assert.equal(onayBekliyor(gorev(["Approve"])), true);
  assert.equal(onayBekliyor(gorev(["Approve"], false)), false);
});

/** Kodda m adını yeniden bağlayan yerler: tanım, parametre, yıkım. Dizgeler önceden ayrılmış olmalı. */
function golgeler(kod) {
  const bulunan = [...kod.matchAll(/\b(?:const|let|var|function|class)\s+m(?![\w$])|(?<![\w$.])m\s*=>/g)].map((x) => x[0]);
  const kaliplar = [/\(([^()]*)\)\s*(?:=>|\{)/g, /\b(?:const|let|var)\s*([[{][^=;]*?[\]}])\s*(?:=|of\b|in\b)/g];
  for (const kalip of kaliplar) {
    for (const [tam, ic] of kod.matchAll(kalip)) if (/(?:^|[,{[:]|\.\.\.)\s*m\s*(?=$|[,}\]=])/.test(ic)) bulunan.push(tam);
  }
  return bulunan;
}

test("m import eden dosyalarda m gölgelenmez", () => {
  for (const ornek of ["const m = 1;", "for (const m of x) {}", "x.map((m) => m);", "x.map(m => m);", "function f(a, m) {}", "const { a: m } = b;", "const [a, m] = b;"]) {
    assert.notDeepEqual(golgeler(ornek), [], ornek);
  }
  assert.deepEqual(golgeler('m(§0§); x.map((k) => m(k, { m: 1 })); const a = { m };'), []);
  const kalan = kaynaklar.filter(({ kod }) => /import\s*\{[^}]*(?<![\w$])m(?![\w$])[^}]*\}\s*from\s*§/.test(kod))
    .flatMap(({ dosya, kod }) => golgeler(kod.replace(/import\s*\{[^}]*\}\s*from\s*§\d+§;?/g, "")).map((g) => `${dosya}: ${g}`));
  assert.deepEqual(kalan, []);
});

test("görev metni arayüz dilinden bağımsız, proje dilindedir", (t) => {
  t.after(() => dilAyarla("en"));
  const gorev = { no: 3, ad: "Ad", olcut: [{ ad: "Ölçüt", tamam: false }], bagimli: [], asama: "denetim", soru: null };
  const kur = (arayuz, proje, rol) => {
    dilAyarla(arayuz);
    return gorevMetni({ dil: proje, komut: "node pano.mjs", yol: "/p", gorev, rol, devam: true, pano: { gorevler: [] },
      surdurulen: null, kaydedilecek: null, talimat: "Kendi talimatım" });
  };
  const en = kur("tr", "en", "denetleyen");
  assert.match(en, /^Task T-3: Ad\n/);
  assert.match(en, /--secenek "Approve"/);
  assert.match(en, /Latest state on the board:/);
  assert.match(en, /\nKendi talimatım$/);
  assert.doesNotMatch(en, /Kurallar|Onayla|Proje klasörü/);
  assert.equal(kur("en", "en", "denetleyen"), en);
  assert.equal(kur("tr", undefined, "denetleyen"), en);
  const tr = kur("en", "tr", "denetleyen");
  assert.match(tr, /^Görev T-3: Ad\n/);
  assert.match(tr, /--secenek "Onayla"/);
  assert.match(tr, /Panodaki son durum:/);
  assert.doesNotMatch(tr, /Rules|Approve|Project folder/);
  assert.match(kur("tr", "en", "yazan"), /tasi 3 denetim/);
});
