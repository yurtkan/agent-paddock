// Kullanım göstergesinin ayarları. Saf mantık: eksik ya da bozuk alan varsayılana döner.
import { renkGecerli } from "./temalar.js";

// ozet.js'ten alınmaz: ozet → sure → bu dosya döngü olur. Eşitliği testte denetlenir.
const ARACLAR = ["claude", "codex", "agy"];

/** renkler.normal null: temanın vurgusu. Eşikler her zaman KULLANILAN yüzdeye göredir. */
export const KULLANIM_VARSAYILAN = Object.freeze({
  goster: "kullanilan", bicim: "cubuk", renklendirme: "durum",
  renkler: Object.freeze({ normal: null, dikkat: "#eec27a", kritik: "#ff8f7d" }),
  dikkat: 80, kritik: 95,
  hizUyarisi: true, gecenCizgi: false, tahmin: true, yenilenme: true,
  araclar: Object.freeze([...ARACLAR]),
});

export const ESIK_ADIMI = 5;
const secenek = (deger, secenekler, varsayilan) => (secenekler.includes(deger) ? deger : varsayilan);
const renkCoz = (deger, varsayilan) => (renkGecerli(deger) ? deger.toLowerCase() : varsayilan);
const esikGecerli = (deger) => Number.isInteger(deger) && deger % ESIK_ADIMI === 0 && deger >= 5 && deger <= 100;

export function kullanimAyarCoz(kayit) {
  const v = KULLANIM_VARSAYILAN;
  const k = kayit && typeof kayit === "object" ? kayit : {};
  let dikkat = esikGecerli(k.dikkat) ? k.dikkat : v.dikkat;
  let kritik = esikGecerli(k.kritik) ? k.kritik : v.kritik;
  if (kritik - dikkat < ESIK_ADIMI) ({ dikkat, kritik } = v);
  const acik = (alan) => (typeof k[alan] === "boolean" ? k[alan] : v[alan]);
  return {
    goster: secenek(k.goster, ["kullanilan", "kalan"], v.goster),
    bicim: secenek(k.bicim, ["cubuk", "halka", "sayi"], v.bicim),
    renklendirme: secenek(k.renklendirme, ["durum", "arac", "tek"], v.renklendirme),
    renkler: {
      normal: renkCoz(k.renkler?.normal, v.renkler.normal),
      dikkat: renkCoz(k.renkler?.dikkat, v.renkler.dikkat),
      kritik: renkCoz(k.renkler?.kritik, v.renkler.kritik),
    },
    dikkat, kritik,
    hizUyarisi: acik("hizUyarisi"), gecenCizgi: acik("gecenCizgi"), tahmin: acik("tahmin"), yenilenme: acik("yenilenme"),
    araclar: Array.isArray(k.araclar) ? ARACLAR.filter((a) => k.araclar.includes(a)) : [...v.araclar],
  };
}

/** Bir eşiği bir adım oynatır; diğeriyle arası en az 5 kalır. */
export function esikDegistir({ dikkat, kritik }, alan, yon) {
  const adim = yon * ESIK_ADIMI;
  return alan === "dikkat"
    ? { dikkat: Math.min(kritik - ESIK_ADIMI, Math.max(5, dikkat + adim)), kritik }
    : { dikkat, kritik: Math.min(100, Math.max(dikkat + ESIK_ADIMI, kritik + adim)) };
}

/** "%80’i geçti" eki; eşikler 5'in katıdır. */
export const esikEki = (esik) => (esik % 10 === 5 ? "i"
  : { 10: "u", 20: "yi", 30: "u", 40: "ı", 50: "yi", 60: "ı", 70: "i", 80: "i", 90: "ı", 0: "ü" }[esik % 100]);

/** Ekrana yazılan tam sayı. "Kalan"da kullanılanın tümleyeni. */
export function gorunenYuzde(yuzde, goster) {
  if (!Number.isFinite(yuzde)) return null;
  const tam = Math.round(yuzde);
  return goster === "kalan" ? Math.max(0, 100 - tam) : tam;
}

/** Dolgu ve çizgi rengi. temaRengi: vurgu; aracRengi: aracın kendi rengi. */
export function dolguRengi(ayar, seviye, temaRengi, aracRengi) {
  const normal = ayar.renkler.normal ?? temaRengi;
  if (ayar.renklendirme === "tek") return normal;
  if (seviye !== "normal") return ayar.renkler[seviye];
  return ayar.renklendirme === "arac" ? aracRengi ?? normal : normal;
}

/** Halka yayının noktaları: tepeden saat yönünde, kutunun yüzdesi olarak. */
export function halkaNoktasi(oran, yaricap = 40) {
  const aci = oran * 2 * Math.PI;
  return [50 + yaricap * Math.sin(aci), 50 - yaricap * Math.cos(aci)];
}

export function halkaNoktalari(yuzde, yaricap) {
  const oran = Math.min(1, Math.max(0, yuzde / 100));
  const parca = Math.ceil(oran * 48);
  return parca ? Array.from({ length: parca + 1 }, (_, i) => halkaNoktasi(oran * i / parca, yaricap)) : [];
}
