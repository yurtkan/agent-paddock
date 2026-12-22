import { m } from "./dil.js";
export const ARACLAR = ["claude", "codex", "agy"];
export const VARSAYILAN = "varsayılan";
export const MODEL_BAYRAGI = { claude: "--model", codex: "-m", agy: "--model" };
export const modelGecerli = (model) => typeof model === "string" &&
  (model === VARSAYILAN || /^[A-Za-z0-9][A-Za-z0-9._:+-]{0,79}$/.test(model));
const nesne = (v) => v && typeof v === "object" && !Array.isArray(v);
// Tek U+FE0F emoji sunumu için kalabilir. Ardışık seçiciler kabul edilmez.
const gizliTalimatKarakteri = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\p{Cf}\p{Co}\p{Cs}\p{Cn}\p{Zl}\p{Zp}]|\uFE0F{2}|(?!\uFE0F)\p{Default_Ignorable_Code_Point}/u;
const alanlar = (v, izinler) => nesne(v) && Object.keys(v).every((k) => izinler.includes(k));

export function ayarlariDogrula(veri) {
  if (!alanlar(veri, ["yazan", "denetleyen", "talimat", "dil"])) {
    throw new Error(m("Yalnızca yazan, denetleyen, talimat ve dil alanları kabul edilir."));
  }
  const sonuc = {};
  for (const rol of ["yazan", "denetleyen"]) {
    if (!(rol in veri)) continue;
    const secim = veri[rol];
    if (!alanlar(secim, ["arac", "model"]) || !ARACLAR.includes(secim.arac) || !modelGecerli(secim.model)) {
      throw new Error(m(rol === "yazan" ? "Yazan için geçerli bir araç ve model adı gir."
        : "Denetleyen için geçerli bir araç ve model adı gir."));
    }
    sonuc[rol] = { arac: secim.arac, model: secim.model };
  }
  if ("talimat" in veri) {
    if (typeof veri.talimat !== "string" || veri.talimat.length > 4000 ||
        gizliTalimatKarakteri.test(veri.talimat)) {
      throw new Error(m("Talimat en çok 4000 karakterlik düz metin olmalı."));
    }
    sonuc.talimat = veri.talimat.trim() ? veri.talimat : "";
  }
  // Ajanlara giden metinlerin dili. Eksikse "en" sayılır.
  if ("dil" in veri) {
    if (!["en", "tr"].includes(veri.dil)) throw new Error(m("Ajan dili en ya da tr olmalı."));
    sonuc.dil = veri.dil;
  }
  return sonuc;
}

export function ayarlariCoz(metin) {
  if (metin === null) return {};
  let veri;
  try {
    veri = JSON.parse(metin.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error(m("Geçersiz JSON."));
  }
  return ayarlariDogrula(veri);
}

export function gorevVarsayilanlari(ayarlar) {
  return {
    yazan: ayarlar.yazan ?? { arac: "claude", model: VARSAYILAN },
    denetleyen: ayarlar.denetleyen ?? { arac: "codex", model: VARSAYILAN },
  };
}

export function ajanArgv(argv, arac, model) {
  if (!modelGecerli(model)) throw new Error(m("Model adı geçersiz. Geçerli bir model seç."));
  return model === VARSAYILAN ? [...argv] : [...argv, MODEL_BAYRAGI[arac], model];
}
