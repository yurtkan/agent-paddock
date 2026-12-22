import assert from "node:assert/strict";
import { test } from "node:test";
import { bolunmusAjani, onayBekliyor, terminalAdaylari, terminalKarari } from "../paket/mods/agent-paddock/cekirdek/gorev-durum.js";
import { bosPano, ekle, sor, tasi } from "../paket/mods/agent-paddock/cekirdek/pano.js";

const denetimde = () => tasi(tasi(ekle(bosPano(), { ad: "İş", yazan: { arac: "claude", model: "varsayılan" } }, 1),
  1, "yapiliyor", 2), 1, "denetim", 3);

test("onay yalnız denetimden gelen onay isteğidir", () => {
  const gorev = (pano) => pano.gorevler[0];
  assert.equal(onayBekliyor(gorev(tasi(denetimde(), 1, "bekliyor", 4))), true);
  const isaretsiz = sor(denetimde(), 1, "Onaylıyor musun?", ["Onayla", "Geri gönder"], 4);
  assert.equal(isaretsiz.gorevler[0].soru.onay, false);
  assert.equal(onayBekliyor(gorev(isaretsiz)), false); // yeni soru: metin eşleşmesine bakılmaz
  delete isaretsiz.gorevler[0].soru.onay;
  assert.equal(onayBekliyor(gorev(isaretsiz)), true); // eski kayıt
  assert.equal(onayBekliyor(gorev(sor(denetimde(), 1, "Test çalışsın mı?", ["Onayla ve çalıştır"], 4))), false);
  assert.equal(onayBekliyor(gorev(sor(denetimde(), 1, "Uygun mu?", ["Evet"], 4, undefined, undefined, true))), true);
  assert.equal(onayBekliyor(gorev(sor(denetimde(), 1, "Komut çalışsın mı?", ["Evet", "Hayır"], 4))), false);
  assert.equal(onayBekliyor(gorev(sor(denetimde(), 1, "Hangi dal?", [], 4))), false);
  assert.equal(onayBekliyor(gorev(denetimde())), false);
});

test("soru varsa terminal yalnız soranındır", () => {
  const gorev = { soru: { ajan: "d" }, yazanAjan: "y", denetleyenAjan: "d" };
  assert.deepEqual(terminalAdaylari(gorev), ["d"]);
  assert.deepEqual(terminalAdaylari({ ...gorev, soru: null }), ["y", "d"]);
  assert.deepEqual(terminalAdaylari({ soru: null, yazanAjan: null, denetleyenAjan: null }), []);
});

test("bölünmüş görünüm: seçili kart, ilk bekleyen, çalışan görev ajanı, boş", () => {
  const ajanlar = { y: { status: "working" }, b: { status: "blocked" }, bos: { status: "idle" } };
  const ajan = (_yol, adres) => ajanlar[adres] ?? null;
  const kayit = (yazanAjan, asama = "yapiliyor", soru = null) => ({ yol: "/p", gorev: { asama, soru, yazanAjan, denetleyenAjan: null } });
  const bekleyenler = [{ tur: "soru", ...kayit("b", "bekliyor", { ajan: "b" }) }];
  const gorevler = [kayit("bos"), kayit("y")];
  assert.equal(bolunmusAjani({ kart: kayit("y"), bekleyenler, gorevler, ajan }), ajanlar.y);
  assert.equal(bolunmusAjani({ kart: kayit("kapali"), bekleyenler, gorevler, ajan }), ajanlar.b);
  assert.equal(bolunmusAjani({ kart: null, bekleyenler: [], gorevler, ajan }), ajanlar.y);
  assert.equal(bolunmusAjani({ kart: null, bekleyenler: [], gorevler: [kayit("bos"), kayit("y", "bitti")], ajan }), null);
});

test("bölünmüş terminal: odak başka ajandayken gösterilmez, yeniden istenir", () => {
  assert.deepEqual(terminalKarari("a", "b", undefined, undefined), { odakla: true, goster: null });
  assert.deepEqual(terminalKarari("a", "a", "a", "b"), { odakla: false, goster: "a" });
  assert.deepEqual(terminalKarari("a", "c", "a", "a"), { odakla: true, goster: null });
  assert.deepEqual(terminalKarari("a", "c", "a", "c"), { odakla: false, goster: null });
  assert.deepEqual(terminalKarari("a", null, "a", "c"), { odakla: true, goster: "a" });
  assert.deepEqual(terminalKarari(null, "c", "a", "c"), { odakla: false, goster: null });
});
