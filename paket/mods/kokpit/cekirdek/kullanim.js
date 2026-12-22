import { ARACLAR } from "./ozet.js";

export const yazanSayaci = () => Object.fromEntries(ARACLAR.map((arac) => [arac, 0]));

/** Bugün ve önceki altı yerel takvim günü. Yaz/kış saati geçişinde gün sınırı gece yarısıdır. */
export function bitenGorevGunleri(gorevler, simdi) {
  const bugun = new Date(simdi);
  bugun.setHours(0, 0, 0, 0);
  const gunler = Array.from({ length: 7 }, (_, i) => {
    const gun = new Date(bugun);
    gun.setDate(gun.getDate() + i - 6);
    return { zaman: +gun, sayilar: yazanSayaci(), diger: 0, toplam: 0 };
  });
  for (const { gorev } of gorevler) {
    const bitis = gorev.bitis ?? gorev.degisme;
    if (gorev.asama !== "bitti" || !Number.isFinite(bitis) || bitis > simdi) continue;
    const gun = gunler.find((g, i) => g.zaman <= bitis && bitis < (gunler[i + 1]?.zaman ?? Infinity));
    if (!gun) continue;
    const arac = gorev.yazan?.arac;
    if (ARACLAR.includes(arac)) gun.sayilar[arac]++;
    else gun.diger++;
    gun.toplam++;
  }
  return gunler;
}
