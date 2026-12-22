import assert from "node:assert/strict";
import test from "node:test";
import { bitenGorevGunleri } from "../paket/mods/agent-paddock/cekirdek/kullanim.js";

const tarih = (gun, saat = 0) => +new Date(2026, 2, gun, saat);
const gorev = (bitis, arac, ek = {}) => ({
  gorev: { asama: "bitti", bitis, degisme: tarih(10), yazan: arac ? { arac } : null, ...ek },
});

test("bitişler yedi yerel takvim gününe gece yarısı sınırlarıyla gruplanır", () => {
  const simdi = tarih(10, 12);
  const gunler = bitenGorevGunleri([
    gorev(tarih(4) - 1, "claude"),
    gorev(tarih(4), "claude"),
    gorev(tarih(9) - 1, "codex"),
    gorev(tarih(9), "agy"),
    gorev(undefined, "codex", { degisme: tarih(10) - 1 }),
    gorev(tarih(10), null),
    gorev(simdi, "codex"),
    gorev(simdi + 1, "agy"),
    gorev(simdi, "claude", { asama: "plan" }),
  ], simdi);
  assert.deepEqual(gunler.map((g) => g.zaman), [4, 5, 6, 7, 8, 9, 10].map((gun) => tarih(gun)));
  assert.deepEqual(gunler.map((g) => g.toplam), [1, 0, 0, 0, 1, 2, 2]);
  assert.deepEqual(gunler[0].sayilar, { claude: 1, codex: 0, agy: 0 });
  assert.deepEqual(gunler[5].sayilar, { claude: 0, codex: 1, agy: 1 });
  assert.deepEqual(gunler[6].sayilar, { claude: 0, codex: 1, agy: 0 });
  assert.equal(gunler[6].diger, 1);
});

test("yerel gün aralıkları ay değişiminde takvim sırasını korur", () => {
  const simdi = tarih(2, 12);
  const oncekiAy = +new Date(2026, 1, 28, 23, 59);
  const gunler = bitenGorevGunleri([gorev(oncekiAy, "claude"), gorev(tarih(1), "agy")], simdi);
  assert.deepEqual(gunler.map((g) => new Date(g.zaman).getDate()), [24, 25, 26, 27, 28, 1, 2]);
  assert.deepEqual(gunler.map((g) => g.toplam), [0, 0, 0, 0, 1, 1, 0]);
});
