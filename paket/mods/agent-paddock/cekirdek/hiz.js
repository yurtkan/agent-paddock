// Türkçe I, İ, ı ve i aramada aynı harf sayılır.
export const aramaMetni = (metin) => metin.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/ı/g, "i");

export function ara(kayitlar, sorgu) {
  const kelimeler = aramaMetni(sorgu).trim().split(/\s+/).filter(Boolean);
  return kayitlar.filter(({ ad, alt = "", es = "" }) => {
    const metin = aramaMetni(`${ad} ${alt} ${es}`);
    return kelimeler.every((k) => metin.includes(k));
  });
}

export function sonSecim(ekran, yol, ekranlar, projeVar) {
  return { ekran: ekranlar.includes(ekran) ? ekran : "genel", yol: projeVar ? yol : null };
}

export function bildirimGizli(ekran, secili, hedef, terminal) {
  return ekran === "genel" ||
    (["gorevler", "ofis"].includes(ekran) && (!secili || secili === hedef.yol)) ||
    (ekran === "terminal" && Boolean(terminal) && terminal === hedef.adres);
}

export const soruKimligi = (yol, gorev) => JSON.stringify([yol, gorev.no, gorev.soru.zaman]);

// Açılır pencerenin konumu Herdr pencere pikseli, içeriğin ölçüsü ve kenar boşluğu mantıksal piksel.
// Kart 400 px, pencere kenarından 12 px içeride.
const KART_EN = 400;
export const KART_KENAR = 12;

export function bildirimYerlesimi({ width: en, height: boy }, yakinlastirma, icerikBoyu) {
  const kenar = KART_KENAR;
  const width = Math.min(KART_EN, Math.floor(en / yakinlastirma - 2 * kenar));
  const azamiBoy = Math.floor(boy / yakinlastirma - 2 * kenar);
  if (width < 1 || azamiBoy < 1) return null;
  return {
    width, azamiBoy,
    at: {
      x: en - (kenar + width) * yakinlastirma,
      y: boy - (kenar + Math.min(icerikBoyu ?? 0, azamiBoy)) * yakinlastirma,
    },
  };
}
