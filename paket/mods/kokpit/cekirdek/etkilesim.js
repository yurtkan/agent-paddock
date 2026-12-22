// Görevler, Genel bakış ve üst çubuğun ortak etkileşim kuralları. Saf.
import { m } from "./dil.js";
import { soruKimligi } from "./hiz.js";

/** Yanıt taslakları soru başınadır (yol, görev no, soru zamanı): soru değişince eskisi taşınmaz. */
export class Taslaklar {
  kayit = new Map();

  al(yol, gorev) { return gorev.soru ? this.kayit.get(soruKimligi(yol, gorev)) ?? null : null; }

  /** Kapanan soruların kaydını bırakır. */
  birak(veri, yollar) {
    for (const anahtar of kapananlar(this.kayit.keys(), veri, yollar)) this.kayit.delete(anahtar);
  }

  /** Eksikse uret(anahtar) ile kurar; yeni kurulduysa true. render'dan çağrılmaz. */
  kur(yol, gorev, uret) {
    if (!gorev.soru) return false;
    const anahtar = soruKimligi(yol, gorev);
    if (this.kayit.has(anahtar)) return false;
    this.kayit.set(anahtar, uret(anahtar));
    return true;
  }
}

/** Sorusu kapanan taslak anahtarları. veri: PanoErisim.oku(); yollar: okunan projeler.
 *  Okunmayan ya da okunamayan projenin taslağına dokunulmaz. */
export function kapananlar(anahtarlar, { durum, gorevler, hatalar }, yollar) {
  if (durum === "yukleniyor") return [];
  const okunan = new Set(yollar);
  for (const h of hatalar) okunan.delete(h.yol);
  const acik = new Set(gorevler.filter((k) => k.gorev.soru).map((k) => soruKimligi(k.yol, k.gorev)));
  return [...anahtarlar].filter((a) => !acik.has(a) && okunan.has(JSON.parse(a)[0]));
}

/** Başarılı gönderimden sonra alan yalnızca gönderilen metni hâlâ taşıyorsa boşaltılır. */
export const bosaltilir = (alandaki, gonderilen) => alandaki === gonderilen;

/** Üst çubuğun Görevler'e bıraktığı istek. yol: tıklama anındaki proje, yoksa null. */
export const gorevIstegi = (ad, yol, kimlik) => ({ ad, yol, kimlik });

/** Açık formun metni korunur: ikinci "Yeni görev" yalnızca odaklar. */
export const istekIsi = (istek, formAcik) =>
  (!istek ? null : istek.ad === "geriAl" ? "geriAl" : formAcik ? "odakla" : "yeni");

/** Yeni görev formunun projesi. İstenen proje kapandıysa null: başka projeye düşülmez. */
export const formProjesi = (istenen, yollar, secili) =>
  (istenen ? (yollar.includes(istenen) ? istenen : null) : secili ?? yollar[0] ?? null);

/** Ajanı karta yazmadan hemen önce, güncel panoyla. Sorun yoksa null.
 *  cizilenYazan: kullanıcının gördüğü bağ. surukle: yalnızca boş ve kilitsiz karta. */
export function bagHatasi(pano, no, { cizilenYazan, ajanProjede, yazanCanli, surukle }) {
  const gorev = pano?.gorevler.find((g) => g.no === no);
  if (!gorev) return m("Görev artık yok.");
  if (!ajanProjede) return m("Ajan bu görevin projesinde değil.");
  if (gorev.asama === "bitti") return m("Bu görev bitti.");
  if (gorev.yazanAjan !== cizilenYazan) return m("Kartın bağı değişti. Yeniden dene.");
  if (!surukle) return null;
  if (yazanCanli) return m("Bu görevin ajanı var.");
  const bekleyen = gorev.bagimli.find((n) => pano.gorevler.find((g) => g.no === n)?.asama !== "bitti");
  return bekleyen ? m("Önce T-{no} bitmeli.", { no: bekleyen }) : null;
}
