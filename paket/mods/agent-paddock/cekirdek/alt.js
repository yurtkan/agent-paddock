import { programAraci } from "./ozet.js";

// Terminal kapanınca birlikte kapanacak, ekranda yeri olmayan alt ajanlar.

/** terminaller: terminals() kayıtları; kapananlar: kapatılan adresler; bolmeli: bölmesi olan adresler.
 *  Bölmesi ya da herdr.space etiketi olan ve outlive-parent çocuklar kalır; altlarına da inilmez. */
export function altTerminaller(terminaller, kapananlar, bolmeli) {
  const kalan = new Set(bolmeli);
  const gorulen = new Set(kapananlar);
  const sira = [...kapananlar];
  const alt = [];
  for (let i = 0; i < sira.length; i++) {
    for (const t of terminaller) {
      if (t.parent !== sira[i] || gorulen.has(t.address)) continue;
      if (kalan.has(t.address) || t.labels?.["herdr.space"] || t.die_with_parent === false) continue;
      gorulen.add(t.address);
      sira.push(t.address);
      if (t.state === "live") alt.push(t);
    }
  }
  return alt;
}

/** Durum bildiren canlı bir ajan programı mı (kabuk değil)? Bölmesiz alt ajanlar da buradadır. */
export const ajanTerminali = (t) =>
  // program.agent terminals()'ta Claude için de false gelebiliyor; tanınan araç da yeter.
  t?.state === "live" && Boolean(t.status) && Boolean(t.program) && !t.program.shell &&
  (t.program.agent === true || programAraci(t.program) !== null);
