// Görevler'in geri alma geçmişi ve proje başına yazım sırası. Saf.

const kuyruk = new Map();

/** Aynı anahtarın işleri çağrı sırasıyla, biri bitince öteki çalışır. */
export function sirada(anahtar, is) {
  const sonuc = (kuyruk.get(anahtar) ?? Promise.resolve()).then(is);
  kuyruk.set(anahtar, sonuc.catch(() => {}));
  return sonuc;
}

/** Adımlar { yol, kimlik }. ekle ve geriAl, sirada(yol) içinde çağrılır: sıra pano yazım sırasıdır. */
export class Gecmis {
  adimlar = [];

  ekle(adim) {
    if (adim.kimlik) this.adimlar = [...this.adimlar.slice(-9), adim];
  }

  sonYol() { return this.adimlar.at(-1)?.yol; }

  /** uygula(adim) hata verirse geçmiş durur. Pano değiştiyse o projenin adımları,
   *  kayıt budandıysa yalnızca o adım silinir. */
  async geriAl(yol, uygula) {
    const adim = this.adimlar.findLast((a) => a.yol === yol);
    if (!adim) return false;
    try {
      await uygula(adim);
    } catch (e) {
      const ileti = String(e?.message ?? e);
      if (/Pano bu arada değişti|The board changed in the meantime/.test(ileti)) this.adimlar = this.adimlar.filter((a) => a.yol !== yol);
      else if (/Bu adım artık geri alınamıyor|This step can no longer be undone/.test(ileti)) this.adimlar = this.adimlar.filter((a) => a !== adim);
      throw e;
    }
    this.adimlar = this.adimlar.filter((a) => a !== adim);
    return true;
  }
}
