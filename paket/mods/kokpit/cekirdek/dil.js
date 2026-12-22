// Arayüz dili. Anahtar Türkçe metnin kendisi; İngilizce karşılıklar sözlüklerde.
// m() modül yüklenirken çağrılmaz: dil sonradan değişebilir.
import genel from "./dil/genel-en.js";
import ekran from "./dil/ekran-en.js";

let secili = "en";
export const dilAyarla = (kod) => { secili = kod === "tr" ? "tr" : "en"; };
export const dil = () => secili;

const sozlukte = (sozluk, anahtar) => (Object.hasOwn(sozluk, anahtar) ? sozluk[anahtar] : undefined);

// m("Metin {ad}", { ad }); sözlük değeri { one, other } ise biçimi `n` seçer.
export const m = (anahtar, degerler) => mDil(secili, anahtar, degerler);

/** Arayüz dilinden bağımsız çeviri: ajanlara giden metinler proje ayarının dilini kullanır. */
export function mDil(kod, anahtar, degerler = {}) {
  // "bağlam|Metin": aynı Türkçe sözün İngilizcede ayrıldığı yerler. Bağlam ekranda görünmez.
  let metin = kod === "tr" ? anahtar.replace(/^[a-z]+\|/, "") : sozlukte(genel, anahtar) ?? sozlukte(ekran, anahtar) ?? anahtar;
  if (typeof metin === "object") metin = degerler.n === 1 ? metin.one : metin.other;
  return metin.replace(/\{(\w+)\}/g, (tam, ad) => (Object.hasOwn(degerler, ad) ? String(degerler[ad]) : tam));
}
