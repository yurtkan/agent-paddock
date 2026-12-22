import { test } from "node:test";
import assert from "node:assert/strict";
import { yolAnahtari, mutlakMi } from "../paket/mods/agent-paddock/cekirdek/yol.js";

const ayni = (a, b, p) => assert.equal(yolAnahtari(a, p), yolAnahtari(b, p));
const farkli = (a, b, p) => assert.notEqual(yolAnahtari(a, p), yolAnahtari(b, p));

test("macOS/Linux: sondaki ayraç yok sayılır, harf ve ters bölü korunur", () => {
  for (const p of ["macos", "linux"]) {
    ayni("/a/b/", "/a/b", p);
    ayni("/a//b", "/a/b", p);
    farkli("/a/B", "/a/b", p);
    farkli("/a\\b", "/a/b", p);
    assert.equal(yolAnahtari("/", p), "/");
  }
});

test("Windows: ayraç ve büyük/küçük harf farkı yok sayılır", () => {
  ayni("C:\\Dev\\Proje\\", "c:/dev/proje", "windows");
  farkli("C:\\Dev\\a", "D:\\Dev\\a", "windows");
});

test("Windows: sürücü ve UNC kökleri korunur", () => {
  assert.equal(yolAnahtari("C:\\", "windows"), "c:\\");
  assert.equal(yolAnahtari("C:/", "windows"), "c:\\");
  assert.equal(yolAnahtari("\\\\Sunucu\\Pay\\", "windows"), "\\\\sunucu\\pay");
  ayni("//sunucu/pay/x", "\\\\sunucu\\pay\\x", "windows");
  farkli("\\\\sunucu\\pay", "\\sunucu\\pay", "windows");
});

test("mutlak yol", () => {
  assert.ok(mutlakMi("/a", "macos"));
  assert.ok(!mutlakMi("a/b", "linux"));
  assert.ok(!mutlakMi("C:\\a", "macos"));
  assert.ok(mutlakMi("C:\\a", "windows"));
  assert.ok(mutlakMi("d:/a", "windows"));
  assert.ok(mutlakMi("\\\\s\\p", "windows"));
  assert.ok(!mutlakMi("\\a", "windows"));
  assert.ok(!mutlakMi("/a", "windows"));
  assert.ok(!mutlakMi("C:a", "windows"));
  assert.ok(!mutlakMi("\\\\sunucu", "windows"));
});
