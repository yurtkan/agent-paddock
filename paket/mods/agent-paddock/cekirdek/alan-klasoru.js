import { yolAnahtari } from "./yol.js";

export function alanKlasoru({ cwd, folder, kok, kayitli = [], ev, platform }) {
  if (!cwd) return folder;
  const anahtar = yolAnahtari(cwd, platform);
  const evAnahtari = ev && yolAnahtari(ev, platform);
  const ayrac = platform === "windows" ? "\\" : "/";
  const derinlik = (yol) => yol.split(ayrac).filter(Boolean).length;
  const kokAnahtari = kok && yolAnahtari(kok, platform);
  let secim = kokAnahtari && (kokAnahtari !== evAnahtari || kokAnahtari === anahtar) ? kok : null;
  let enDerin = secim ? derinlik(kokAnahtari) : -1;
  for (const yol of kayitli) {
    if (!yol) continue;
    const aday = yolAnahtari(yol, platform);
    if (aday === evAnahtari && aday !== anahtar) continue;
    const onEk = aday.endsWith(ayrac) ? aday : aday + ayrac;
    if (aday !== anahtar && !anahtar.startsWith(onEk)) continue;
    const derin = derinlik(aday);
    if (derin <= enDerin && aday !== kokAnahtari) continue;
    secim = yol;
    enDerin = derin;
  }
  return secim ?? cwd;
}

export function ilkTerminaller(bolmeler) {
  const ilk = new Map();
  for (const p of bolmeler) if (p.terminal && !ilk.has(p.tab)) ilk.set(p.tab, p);
  return ilk;
}

export function alanGozle(s, bolme) {
  return { cwd: bolme?.cwd || null, folder: s.folder, branch: bolme ? bolme.branch ?? null : s.branch ?? null };
}

/** Gözlem ve benimsenen klasör ayrı tutulur. İlk gözlem beklemez. */
export function alanIzle(onceki, gozlem, simdi, { kok, kayitli, ev, platform }) {
  const anahtar = gozlem.cwd && yolAnahtari(gozlem.cwd, platform);
  const baslangic = onceki?.anahtar === anahtar ? onceki.baslangic : simdi;
  const ayni = onceki?.benimsenen === anahtar;
  const hazir = anahtar === null || kok !== undefined;
  if (onceki && !ayni && (simdi - baslangic < 5000 || !hazir)) {
    return { ...onceki, anahtar, baslangic };
  }
  return {
    anahtar, baslangic, benimsenen: anahtar,
    folder: alanKlasoru({ ...gozlem, kok, kayitli, ev, platform }),
    branch: gozlem.branch,
  };
}
