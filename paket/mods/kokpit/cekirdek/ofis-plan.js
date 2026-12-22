// Ofisin saf yer hesabı: kim hangi bölgede, hangi yerde ve oraya hangi yoldan gider.
// Ölçüler dünya birimidir (1 birim = görsellerdeki 1 piksel).
import { onayBekliyor } from "./gorev-durum.js";
import { projede } from "./ozet.js";

/** Her bölgede (oda, denetim, karşılama, mola) görünen yer sayısı. */
export const KAPASITE = 4;
export const ODA_EN = 128;
export const SAHNE_BOY = 226;
export const KORIDOR_Y = 134;
/** Çok az projede de ortak alanların sığacağı en az oda sayısı. */
export const EN_AZ_ODA = 3;

export const ORTAK_YER_ARALIGI = { denetim: 48, karsilama: 44, mola: 30 };

export function karakterGorunumu(ad) {
  const kodlar = [...ad].map((c) => c.charCodeAt(0));
  const ozet = kodlar.reduce((s, c) => s * 3 + c, 0);
  const n = Number.isFinite(ozet) ? ozet : kodlar.reduce((s, c) => (s * 3 + c) % 30, 0);
  return { sac: n % 5, ten: n % 3, percem: n % 2 };
}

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

/** i. odanın sol kenarı. */
export const odaX = (i) => i * ODA_EN;

/** Masanın sol üst köşesi. */
export const masaKonumu = (oda, yer) => ({ x: odaX(oda) + (yer % 2 ? 74 : 18), y: yer < 2 ? 46 : 89 });

export const ortakOdaEni = (projeSayisi) => Math.max(EN_AZ_ODA, projeSayisi) * ODA_EN / 3;

export function ofisBalonu({ durum, soru }) {
  if (durum !== "blocked") return null;
  const gorev = soru?.gorev;
  return gorev?.soru && onayBekliyor(gorev)
    ? "balon-bitti" : "balon-soru";
}

/** Karakterin ayak ortası. odalar: gösterilen proje yolları, sırayla. */
export function konum({ bolge, yer }, odalar) {
  const z = ortakOdaEni(odalar.length);
  if (bolge === "denetim" || bolge === "karsilama") {
    const denetim = bolge === "denetim";
    const aralik = ORTAK_YER_ARALIGI[bolge];
    const siraKapasitesi = 1 + Math.floor((z - 28 - 16) / aralik);
    const ilkSira = yer < siraKapasitesi;
    const x = (denetim ? 0 : z) + 28 + (yer % siraKapasitesi) * aralik;
    const y = denetim ? (ilkSira ? 184 : 209) : (ilkSira ? 208 : 178);
    return { x: Math.round(x), y };
  }
  if (bolge === "mola") return { x: Math.round(2 * z + 32 + yer * ORTAK_YER_ARALIGI.mola), y: 190 };
  const oda = Math.max(0, odalar.indexOf(bolge.slice("oda:".length)));
  return { x: odaX(oda) + (yer % 2 ? 92 : 36), y: yer < 2 ? 70 : 113 };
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

/** Retina görselleri için sığan en büyük hazır kat; 2 katın altı kaydırılır. */
export function olcek(sahneEn, alanEn, alanBoy) {
  return [4, 3.5, 3, 2.5].find((k) => sahneEn * k <= alanEn && SAHNE_BOY * k <= alanBoy) ?? 2;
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

// Alt odaların piksel çizimi. PNG üreticisi ve geniş sahne aynı mobilya ölçülerini kullanır.
const KITAP = ["#b5483f", "#4d8396", "#d0b25e", "#d8d6c6", "#5c8f62"];

export const ofisTahta = (r, x, y, w, h, c) => {
  r(x, y, w, h, c);
  for (let q = 0; q < h; q += 6) {
    r(x, y + q, w, 1, "#00000026");
    for (let s = q % 12 ? 8 : 26; s < w; s += 36) r(x + s, y + q, 1, 6, "#00000026");
  }
};
export const ofisSaksi = (r, bx, x, y) => {
  bx(x, y, 7, 6, "#9a5a3c", "#bb7450");
  r(x - 2, y - 7, 4, 5, "#3e7a4c");
  r(x + 5, y - 8, 4, 6, "#3e7a4c");
  r(x + 2, y - 11, 3, 10, "#58a068");
  r(x - 1, y - 4, 9, 3, "#4c8d5b");
};
const raf = (r, bx, x, y) => {
  bx(x, y, 24, 20, "#6b452c");
  for (let k = 0; k < 2; k++) {
    r(x + 2, y + 2 + k * 9, 20, 7, "#2c1c12");
    for (let q = 0; q < 9; q++) {
      const h = 6 - ((q * 7 + k) % 3);
      r(x + 3 + q * 2, y + 3 + k * 9 + ((q * 7 + k) % 3), 2, h, KITAP[(q * 3 + k) % 5]);
    }
  }
};
const ODA_TAHTASI = { denetim: "#33464a", karsilama: "#4a372e", mola: "#363c54" };

export function ortakOdaCiz(bolge, en, r, cerceve) {
  const bx = (x, y, w, h, renk, ust) => {
    r(x - 1, y - 1, w + 2, h + 2, cerceve);
    r(x, y, w, h, renk);
    if (ust) r(x, y, w, 1, ust);
  };
  r(0, 0, en, 86, cerceve);
  ofisTahta(r, 2, 0, en - 4, 84, ODA_TAHTASI[bolge]);
  if (bolge === "denetim") {
    raf(r, bx, en - 32, 3);
    bx(14, 47, en - 32, 15, "#8d6040", "#b38258");
    r(14, 59, en - 32, 3, "#5d3c24");
    for (let x = 24; x < en - 34; x += 24) {
      bx(x, 50, 8, 8, "#ecebdf");
      r(x + 1, 52, 6, 1, "#7c8a8a");
      r(x + 1, 54, 5, 1, "#7c8a8a");
      r(x + 1, 56, 6, 1, "#c9744f");
    }
    ofisSaksi(r, bx, 8, 77);
  } else if (bolge === "karsilama") {
    r(16, 54, en - 32, 24, "#6e3340");
    r(18, 56, en - 36, 20, "#7f3e4d");
    bx(14, 30, en - 28, 13, "#7a4632", "#ffb08a");
    r(14, 39, en - 28, 4, "#53301f");
    bx(en / 2 - 6, 19, 12, 9, "#c8d0cf");
    r(en / 2 - 5, 20, 10, 6, "#17353a");
    ofisSaksi(r, bx, en - 14, 23);
  } else {
    r(14, 50, 86, 28, "#2d4a5c");
    r(16, 52, 82, 24, "#375a6e");
    bx(20, 32, 74, 10, "#5f7f95", "#7c9db2");
    bx(20, 42, 74, 8, "#4f6d82");
    for (const x of [44, 69]) r(x, 33, 1, 16, "#3c5567");
    bx(15, 36, 6, 16, "#486478");
    bx(93, 36, 6, 16, "#486478");
    bx(40, 62, 34, 8, "#8d6040", "#b38258");
    r(54, 63, 4, 4, "#eef2ee");
    bx(en - 22, 6, 13, 26, "#cdd6d6");
    r(en - 20, 9, 9, 9, "#5fa7c9");
    r(en - 19, 21, 3, 2, "#b5483f");
    bx(en - 42, 16, 14, 16, "#6b452c");
    bx(en - 39, 9, 8, 7, "#3a3f45");
    r(en - 37, 13, 4, 2, "#ffb08a");
  }
}
