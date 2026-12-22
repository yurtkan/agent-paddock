import assert from "node:assert/strict";
import test from "node:test";
import { terminalSorusu } from "../paket/mods/agent-paddock/cekirdek/terminal-soru.js";

const kayit = (no, ajan, yazanAjan = null) => ({ yol: "/proje", gorev: { no, soru: { ajan }, yazanAjan } });
const bir = { pane: "p1", tab: "t1", terminal: "ajan-1" };
const iki = { pane: "p2", tab: "t1", terminal: "ajan-2" };
const birinci = kayit(1, "ajan-1");
const ikinci = kayit(2, "ajan-2");
const sec = (ayar) => terminalSorusu({
  sekme: "t1", bolmeler: [bir, iki], gorevler: [birinci, ikinci], ...ayar,
});

test("odaktaki bölmeyi ve gösterilen terminal değişimini izler", () => {
  const gosterilen = kayit(3, "alt-ajan");
  assert.deepEqual(sec({ odak: { pane: "p2" } }), { bolme: "p2", kayit: ikinci });
  assert.deepEqual(sec({
    odak: { pane: "p2", shown: "alt-ajan" }, gorevler: [ikinci, gosterilen],
  }), { bolme: "p2", kayit: gosterilen });
  assert.deepEqual(sec({ bolmeler: [bir, { ...iki, focused: true }] }), { bolme: "p2", kayit: ikinci });
});

test("odak yoksa büyütülen bölmeyi son bölmeden önce seçer", () => {
  assert.deepEqual(sec({ bolmeler: [bir, { ...iki, zoomed: true }], sonBolme: "p1" }), {
    bolme: "p2", kayit: ikinci,
  });
});

test("tek bölmeyi seçer ve eski soruda yazan ajan adresine bakar", () => {
  const eski = kayit(1, undefined, "ajan-1");
  const baska = { pane: "baska", tab: "t2", terminal: "baska-ajan", focused: true };
  assert.deepEqual(sec({ bolmeler: [baska, bir], odak: { pane: "baska" }, gorevler: [eski] }), {
    bolme: "p1", kayit: eski,
  });
});

test("adres eşleşmiyorsa başka ajanın sorusunu göstermez", () => {
  const baskasinaSoruldu = kayit(4, "ajan-2", "ajan-1");
  assert.deepEqual(sec({ odak: { pane: "p1" }, gorevler: [baskasinaSoruldu] }), { bolme: "p1", kayit: null });
});

test("yanıt alanı odaktayken son bölmeyi korur", () => {
  assert.deepEqual(sec({ sonBolme: "p2", odak: null }), { bolme: "p2", kayit: ikinci });
  assert.deepEqual(sec({ sonBolme: "eski-bolme", odak: null }), { bolme: undefined, kayit: null });
});
