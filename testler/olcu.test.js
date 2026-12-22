import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { KART_KENAR } from "../paket/mods/agent-paddock/cekirdek/hiz.js";

const paket = new URL("../paket/", import.meta.url);
const mod = new URL("mods/agent-paddock/", paket);
const oku = (yol, kok = mod) => readFileSync(new URL(yol, kok), "utf8");
// tema.js ve parcalar.js Herdr modülü ister; sabitler kaynaktan okunur.
const sabit = (yol, ad) => new Function(`return (${oku(yol).match(new RegExp(`const ${ad} = (\\{[\\s\\S]*?\\});`))[1]})`)();
const OLCU = sabit("ortak/tema.js", "OLCU");
const KOSE = sabit("ortak/parcalar.js", "KOSE");
const duzen = JSON.parse(oku("layouts/agent-paddock.json", paket));
const bul = (id, d = duzen) => (d.id === id ? d : (d.children ?? []).map((c) => bul(id, c)).find(Boolean));

test("düzen ile OLCU aynı; yüzey araları tek kenar payı", () => {
  assert.equal(bul("sidebar").size.px, OLCU.menu);
  assert.equal(bul("ust").size.px, OLCU.kenar + 48 + OLCU.kenar);
  assert.equal(bul("yan").size.px, OLCU.yan);
  assert.equal(KART_KENAR, OLCU.kenar);
  // Ekranların solu, sağı ve altı: 1 px boşluk bloğu + gap.
  for (const [id, bosluk] of [["govde-satir", "govde-sol"], ["govde-satir", "govde-sag"], ["govde", "govde-alt"]]) {
    assert.equal(bul(id).gap + bul(bosluk).size.px, OLCU.kenar, bosluk);
  }
  assert.equal(bul("gorevler").gap, OLCU.kenar);
  assert.deepEqual(duzen.traffic_lights, [OLCU.kenar + 14, OLCU.kenar + 14]);
});

test("köşe kuralı: iç köşe dıştan büyük olmaz", () => {
  for (const i of [0, 1]) {
    assert.ok(KOSE.icKart[i] <= KOSE.kart[i] && KOSE.kart[i] <= KOSE.panel[i]);
    assert.ok(KOSE.satir[i] <= KOSE.panel[i] - (i ? 4 : 8));
  }
  assert.equal(KOSE.acilir[0] - 4, KOSE.satir[0]);
  for (const id of ["terminal", "ofis", "gorev-terminal-kutu"]) assert.equal(bul(id).radius, KOSE.panel[0], id);
});

test("ekranlarda ham köşe sayısı yok: yalnız 1, 2, 4 ya da kose/hap", () => {
  for (const klasor of ["ekranlar/", "ekranlar/ayar/", "ortak/"]) {
    for (const ad of readdirSync(new URL(klasor, mod)).filter((a) => a.endsWith(".js"))) {
      for (const [, deger] of oku(klasor + ad).matchAll(/\.rounded\(([^()]*(?:\([^()]*\))?[^()]*)\)/g)) {
        assert.match(deger, /^([124]|r|kose\(.*\)|hap\(.*\))$/, `${klasor}${ad}: rounded(${deger})`);
      }
    }
  }
});
