// Temayı düzen dosyasına yazan tek sıra ve henüz okunamayan seçim. Saf: herdr kullanmaz.
// layout.set büyük düzeni reddettiği için dosya metin olarak yazılır; Herdr canlı yükler.
import { m } from "./dil.js";
import { eskiImza, temaDuzeni, temaImzasi, VARSAYILAN_SECIM } from "./temalar.js";

function gez(dugum, is) {
  if (!dugum) return;
  is(dugum);
  for (const c of dugum.children ?? []) gez(c, is);
}

// Ekrandaki yığınların açık çocuğu dosyaya da geçer: yazınca bakılan ekran değişmez.
function ekranlariKoru(hedef, acik) {
  const secili = new Map();
  gez(acik, (d) => { if (d.type === "stack" && d.active) secili.set(d.id, d.active); });
  gez(hedef, (d) => {
    const cocuk = d.type === "stack" && secili.get(d.id);
    if (cocuk && d.children?.some((c) => c.id === cocuk)) d.active = cocuk;
  });
}

function cozumle(metin) {
  if (metin === null) throw new Error(m("Düzen dosyası bulunamadı."));
  const duzen = JSON.parse(metin);
  if (!duzen || typeof duzen !== "object" || !duzen.type) throw new Error(m("Düzen dosyası bozuk."));
  return duzen;
}

// Kurulumun yeni yazdığı düzen: tema alanları paketteki (varsayılan) gibidir.
const paketDuzeni = (duzen) => temaImzasi(duzen) === temaImzasi(temaDuzeni(duzen, VARSAYILAN_SECIM));

/** oku() → metin ya da null; yaz(metin, beklenen); secim() → son seçim; acik() → görünen düzen;
 *  sonKayit() / kayitYaz({ imza, paket }): son uygulanan temanın izi ve o anki paket özeti;
 *  paket(): kurucunun yazdığı paket özeti ya da null. acilis: kendiliğinden uygulama; dosyaya yalnız
 *  son uygulanan hâldeyse ya da kurulum yeni bir paket yazdıysa (özet değişti, düzen paket hâlinde)
 *  dokunulur. Elle varsayılana dönmek yenileme sayılmaz; özet yoksa da dokunulmaz.
 *  Döndürdüğü işlev sırayı yürütür: aynı anda tek yazım vardır, sırada gelen istekte son seçim yazılır. */
export function temaYazari({ oku, yaz, secim, acik, paket, sonKayit, kayitYaz }) {
  let suren = null;
  let yeniden = false;
  let elle = true;
  async function bir() {
    for (let deneme = 1; ; deneme++) {
      const metin = await oku();
      const duzen = cozumle(metin);
      const imza = temaImzasi(duzen);
      const ozet = await paket();
      const son = sonKayit();
      const kaydet = (yeni) => kayitYaz({ imza: yeni, paket: ozet });
      const yenilendi = ozet !== null && ozet !== son?.paket && paketDuzeni(duzen);
      // Önceki sürümün kaydı da "son uygulanan hâl" sayılır.
      const sonHal = imza === son?.imza || (son?.imza != null && eskiImza(duzen) === son.imza);
      if (!elle && !sonHal && !yenilendi) return;
      const hedef = temaDuzeni(duzen, secim());
      if (imza === temaImzasi(hedef)) return kaydet(imza);
      ekranlariKoru(hedef, acik());
      try {
        await yaz(`${JSON.stringify(hedef, null, 2)}\n`, metin);
        return kaydet(temaImzasi(hedef));
      } catch (e) {
        // Dosya arada değiştiyse yeni hâlinden yeniden üretilir.
        if (deneme >= 3) throw e;
      }
    }
  }
  async function sira() {
    try {
      do {
        yeniden = false;
        try {
          await bir();
        } catch (e) {
          if (!yeniden) throw e;
        }
      } while (yeniden);
    } finally {
      suren = null;
    }
  }
  return ({ acilis = false } = {}) => {
    // Sıradayken gelen kullanıcı isteği açılış denetimini kaldırır.
    if (suren) {
      yeniden = true;
      elle ||= !acilis;
    } else {
      elle = !acilis;
      suren = sira();
    }
    return suren;
  };
}

/** Paylaşılan durum aynı turda eski değeri okutabiliyor: son seçim görünene kadar bellekte tutulur. */
export function secimBellegi(oku, yaz) {
  let bekleyen = null;
  const al = () => {
    const kayit = oku();
    if (bekleyen && Object.keys(bekleyen).every((k) => bekleyen[k] === kayit[k])) bekleyen = null;
    return bekleyen ?? kayit;
  };
  return {
    al,
    sec(degisiklik) {
      bekleyen = { ...al(), ...degisiklik };
      yaz(bekleyen);
    },
  };
}
