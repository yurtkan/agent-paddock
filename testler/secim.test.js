import assert from "node:assert/strict";
import { test } from "node:test";
import { listede, vurguTasi } from "../paket/mods/agent-paddock/cekirdek/secim.js";

const liste = [["a", "A"], ["b", "B"], ["c", "C"]];

test("vurgu değerle gezer ve listeden düşen değer seçilmez", () => {
  assert.equal(vurguTasi(liste, "b", "down"), "c");
  assert.equal(vurguTasi(liste, "a", "up"), "c");
  assert.equal(vurguTasi(liste.slice(1), "b", "down"), "c"); // baştan satır düştü
  assert.equal(vurguTasi(liste, "yok", "down"), "a");
  assert.equal(vurguTasi(liste, "yok", "up"), "c");
  assert.equal(vurguTasi([], "a", "down"), undefined);
  assert.equal(vurguTasi(liste, "a", "x"), undefined);
  assert.equal(listede(liste.slice(1), "a"), false);
});
