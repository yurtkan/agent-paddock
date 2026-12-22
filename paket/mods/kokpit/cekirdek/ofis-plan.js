// Ofisin saf yer hesabı: kim hangi bölgede, hangi yerde ve oraya hangi yoldan gider.
// Ölçüler dünya birimidir (1 birim = görsellerdeki 1 piksel).
import { projede } from "./ozet.js";

/** Her bölgede (oda, denetim, karşılama, mola) görünen yer sayısı. */
export const KAPASITE = 4;
export const ODA_EN = 128;
export const SAHNE_BOY = 226;
export const KORIDOR_Y = 134;
/** Çok az projede de ortak alanların sığacağı en az oda sayısı. */
export const EN_AZ_ODA = 3;

export const ORTAK_YER_ARALIGI = { denetim: 27, karsilama: 26, mola: 22 };

export const odaBolgesi = (yol) => `oda:${yol}`;

/** ajanlar: ortak listedeki ajanlar; kayitlar: [{ yol, gorev }]; projeler: [{ yol, spaceler }].
 *  Gösterilen projelerden birine ait olmayan ajan listeye girmez. Sırası adrese göre sabittir. */
export function ofisAjanlari(ajanlar, kayitlar, projeler) {
  const atalar = new Set(ajanlar.map((a) => a.parent).filter(Boolean));
  const liste = [];
  for (const ajan of ajanlar) {
    const proje = projeler.find((p) => projede(ajan, p.spaceler));
    if (!proje) continue;
    const panodakiler = kayitlar.filter((k) => k.yol === proje.yol);
    const soru = panodakiler.find((k) => k.gorev.soru && (k.gorev.soru.ajan ?? k.gorev.yazanAjan) === ajan.address) ?? null;
    const denetim = panodakiler.find((k) => k.gorev.asama === "denetim" && k.gorev.denetleyenAjan === ajan.address) ?? null;
    const gorev = soru ?? denetim
      ?? panodakiler.find((k) => k.gorev.asama !== "bitti" && (k.gorev.yazanAjan === ajan.address || k.gorev.denetleyenAjan === ajan.address))
      ?? null;
    const durum = soru || ajan.status === "blocked" ? "blocked"
      : ajan.status === "working" || ajan.status === "done" ? ajan.status : "idle";
    const bolge = durum === "blocked" ? "karsilama"
      : denetim ? "denetim"
        : durum === "working" ? odaBolgesi(proje.yol) : "mola";
    liste.push({ ajan, yol: proje.yol, bolge, soru, gorev, durum, yonetici: atalar.has(ajan.address) });
  }
  return liste.sort((a, b) => a.ajan.address.localeCompare(b.ajan.address, "en", { numeric: true }));
}

/** onceki: Map adres → { bolge, yer }. Bölgesi değişmeyen ve görünen ajan yerinde kalır; boşalan
 *  yere önce taşanlar, sonra yeni gelenler oturur. yer >= KAPASITE görünmez ("+N"). */
export function yerlestir(liste, onceki = new Map()) {
  const yerler = new Map();
  const dolu = new Map();
  const bolgede = (bolge) => dolu.get(bolge) ?? dolu.set(bolge, new Set()).get(bolge);
  const eskiYer = (x) => {
    const e = onceki.get(x.ajan.address);
    return e?.bolge === x.bolge ? e.yer : Infinity;
  };
  const otur = (x, yer) => {
    bolgede(x.bolge).add(yer);
    yerler.set(x.ajan.address, { bolge: x.bolge, yer });
  };
  const bekleyen = [];
  for (const x of liste) {
    if (eskiYer(x) < KAPASITE) otur(x, eskiYer(x));
    else bekleyen.push(x);
  }
  // Infinity - Infinity NaN verir; "|| 0" yeni gelenlerin sırasını korur.
  for (const x of bekleyen.sort((a, b) => eskiYer(a) - eskiYer(b) || 0)) {
    let yer = 0;
    while (bolgede(x.bolge).has(yer)) yer++;
    otur(x, yer);
  }
  return yerler;
}

/** Bölgede görünmeyen ajanların adresleri, sırayla. */
export const tasanlar = (yerler, bolge) => [...yerler]
  .filter(([, y]) => y.bolge === bolge && y.yer >= KAPASITE)
  .sort((a, b) => a[1].yer - b[1].yer)
  .map(([adres]) => adres);

/** İlk boş masanın sırası; oda doluysa null. */
export function bosMasa(yerler, bolge) {
  const dolu = new Set([...yerler.values()].filter((y) => y.bolge === bolge).map((y) => y.yer));
  for (let i = 0; i < KAPASITE; i++) if (!dolu.has(i)) return i;
  return null;
}

/** i. odanın sol kenarı. Az projede odalar ortak alanların üstünde ortalanır. */
export const odaX = (i, projeSayisi) => Math.max(0, EN_AZ_ODA - projeSayisi) * ODA_EN / 2 + i * ODA_EN;

/** Masanın sol üst köşesi. */
export const masaKonumu = (oda, yer, projeSayisi) => ({ x: odaX(oda, projeSayisi) + (yer % 2 ? 74 : 18), y: yer < 2 ? 46 : 89 });

/** Karakterin ayak ortası. odalar: gösterilen proje yolları, sırayla. */
export function konum({ bolge, yer }, odalar) {
  if (bolge === "denetim") return { x: 24 + yer * ORTAK_YER_ARALIGI.denetim, y: 184 };
  if (bolge === "karsilama") return { x: ODA_EN + 26 + yer * ORTAK_YER_ARALIGI.karsilama, y: 210 };
  if (bolge === "mola") return { x: 2 * ODA_EN + 32 + yer * ORTAK_YER_ARALIGI.mola, y: 192 };
  const oda = Math.max(0, odalar.indexOf(bolge.slice("oda:".length)));
  return { x: odaX(oda, odalar.length) + (yer % 2 ? 92 : 36), y: yer < 2 ? 70 : 113 };
}

/** Koridordan geçen yürüyüş: koridora in, koridor boyunca git, yerine çık. Sıfır boylu adım yok. */
export function yuruyusYolu(nereden, nereye) {
  const adimlar = [{ x: nereden.x, y: KORIDOR_Y }, { x: nereye.x, y: KORIDOR_Y }, nereye];
  let son = nereden;
  return adimlar.filter((a) => {
    const farkli = a.x !== son.x || a.y !== son.y;
    son = a;
    return farkli;
  });
}

/** Durum başına ajan sayısı. */
export function durumSayilari(liste) {
  const sayilar = { blocked: 0, working: 0, done: 0, idle: 0 };
  for (const x of liste) sayilar[x.durum]++;
  return sayilar;
}

/** Sahnenin kat sayısı: 4 ya da 3 sığıyorsa o, yoksa 2. Seçimden (panelden) bağımsızdır. */
export function olcek(sahneEn, alanEn, alanBoy) {
  return [4, 3].find((k) => sahneEn * k <= alanEn && SAHNE_BOY * k <= alanBoy) ?? 2;
}

/** Yanıt taslağının sahibi: (proje, görev no, soru zamanı, ajan). */
export const taslakAnahtari = (soru, adres) => (soru?.gorev.soru
  ? JSON.stringify([soru.yol, soru.gorev.no, soru.gorev.soru.zaman, adres]) : null);

/** Gönderim bitince yalnızca gönderilen anahtarın değişmemiş taslağı temizlenir. */
export const taslakTemizlenir = (simdiki, gonderilen) =>
  simdiki.anahtar === gonderilen.anahtar && simdiki.metin === gonderilen.metin;

/** Aynı anda tek okuma: okuma sürerken gelen istekler bekler, bitince yalnızca sonuncusu okunur.
 *  Eskiyen sonuç uygulanmaz; null isteği bekleyeni iptal eder. gecerli(anahtar) her okumadan önce
 *  sorulur: sırada beklerken ekran, pencere ya da seçim değiştiyse okunmaz. */
export function sonOkuyucu(oku, gecerli = () => true) {
  let istenen = null;
  let suruyor = false;
  return async (anahtar, uygula) => {
    istenen = anahtar;
    if (suruyor || anahtar === null) return;
    suruyor = true;
    try {
      let okunan;
      do {
        okunan = istenen;
        if (!gecerli(okunan)) break;
        const sonuc = await oku(okunan);
        if (istenen === okunan) uygula(sonuc);
      } while (istenen !== null && istenen !== okunan);
    } finally {
      suruyor = false;
    }
  };
}
