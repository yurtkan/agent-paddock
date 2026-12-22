import { readTextFile, openOverlay, shared, setShared } from "herdr";
import { ayarlariCoz } from "../cekirdek/ayarlar.js";
import { anahtarYol } from "./proje.js";
import { nodeCalistir } from "./kota.js";

export const ayarDosyasi = (yol) => `${yol.replace(/[\\/]+$/, "")}/.herdr/ayarlar.json`;

export async function ayarOku(yol) {
  const dosya = ayarDosyasi(yol);
  try {
    const metin = await readTextFile(dosya);
    return { metin, ayarlar: ayarlariCoz(metin) };
  } catch (e) {
    throw new Error(`${e?.message ?? e} ${dosya} dosyasını düzeltip yeniden dene.`);
  }
}

export async function ayarYaz(yol, ayarlar, onceki) {
  const r = await nodeCalistir("pano.mjs", ["--proje", yol, "ayar-yaz", JSON.stringify({ ayarlar, onceki })]);
  if (r.code !== 0) throw new Error(r.stderr.trim() || "Ayarlar kaydedilemedi. Yeniden dene.");
}

export const ayarAc = (yol) =>
  openOverlay({ mod: "kokpit", kind: "dialog", modal: true, width: 520, height: 480, props: { parca: "ayarlar", yol } });

const ONAY = "kokpit.talimatOnayi";
export const onayGerekli = (yol, talimat) => Boolean(talimat && shared(ONAY)?.[anahtarYol(yol)] !== talimat);
export const talimatOnayla = (yol, talimat) => setShared(ONAY, { ...shared(ONAY), [anahtarYol(yol)]: talimat });
