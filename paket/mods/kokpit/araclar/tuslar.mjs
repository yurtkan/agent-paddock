// Mevcut Herdr ayarlarını okur, birleşimi stdout'a verir. Dosyaya yazmaz.
import { readFileSync } from "node:fs";
import { tuslariBirlestir } from "../cekirdek/tuslar.js";

try {
  const yol = process.argv[2];
  if (!yol) throw new Error("Usage: node tuslar.mjs <existing keys.json>");
  const mevcut = JSON.parse(readFileSync(yol, "utf8"));
  if (!mevcut || Array.isArray(mevcut) || typeof mevcut !== "object" ||
      Object.values(mevcut).some((v) => !v || Array.isArray(v) || typeof v !== "object")) {
    throw new Error("The existing keys.json is invalid.");
  }
  const paket = JSON.parse(readFileSync(new URL("../keys.json", import.meta.url), "utf8"));
  const { sonuc, atlanan } = tuslariBirlestir(mevcut, paket);
  for (const { bolum, tus } of atlanan) console.error(`${bolum} / ${tus}: existing binding kept`);
  console.log(JSON.stringify(sonuc, null, 2));
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
