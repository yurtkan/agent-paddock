// Paket kısayollarını ekle. Daha genel ya da daha özel mevcut eşlemeleri gölgeleme.
export function tuslariBirlestir(mevcut, paket) {
  const sonuc = { ...mevcut };
  const atlanan = [];
  for (const [bolum, tuslar] of Object.entries(paket)) {
    const hedef = { ...mevcut[bolum] };
    for (const [tus, eylem] of Object.entries(tuslar)) {
      if (hedef[tus] === eylem) continue;
      const cakisma = ["global", "terminal", "layout:agent-paddock", "mod:agent-paddock"]
        .some((adi) => Object.hasOwn(mevcut[adi] ?? {}, tus));
      if (cakisma) atlanan.push({ bolum, tus });
      else hedef[tus] = eylem;
    }
    sonuc[bolum] = hedef;
  }
  return { sonuc, atlanan };
}
