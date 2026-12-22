import { test } from "node:test";
import assert from "node:assert/strict";
import { altTerminaller } from "../paket/mods/kokpit/cekirdek/alt.js";

const t = (address, parent, ek = {}) => ({ address, parent, die_with_parent: true, labels: {}, state: "live", ...ek });
const adresler = (liste) => liste.map((x) => x.address);

test("alt ajanlar parent zinciri boyunca toplanır", () => {
  const liste = [t("t1", null), t("t3", "t2"), t("t2", "t1"), t("t9", "t8")];
  assert.deepEqual(adresler(altTerminaller(liste, ["t1"], ["t1"])), ["t2", "t3"]);
});

test("bölmesi, herdr.space etiketi olan ve outlive-parent çocuklar kalır, altları da sayılmaz", () => {
  const liste = [
    t("t2", "t1"), t("t3", "t2"),
    t("t4", "t1", { labels: { "herdr.space": "sp1" } }), t("t5", "t4"),
    t("t6", "t1", { die_with_parent: false }), t("t7", "t6"),
  ];
  assert.deepEqual(adresler(altTerminaller(liste, ["t1"], ["t1", "t2"])), []);
});

test("bitmiş alt terminal sayılmaz, döngü takılmaz", () => {
  const liste = [t("t1", "t3"), t("t2", "t1", { state: "exited" }), t("t3", "t2")];
  assert.deepEqual(adresler(altTerminaller(liste, ["t1"], ["t1"])), ["t3"]);
});
