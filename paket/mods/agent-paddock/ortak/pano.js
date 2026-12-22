// Mod tarafı pano erişimi (Görevler, Genel bakış, Ofis). Proje başına <proje>/.herdr/pano.json
// okunur ve izlenir. Uygulama dosyayı yazmaz: tek yazıcı araclar/pano.mjs'tir.
import { m } from "../cekirdek/dil.js";
import { readTextFile, watchFolder, window, checking } from "herdr";
import { coz } from "../cekirdek/pano.js";
import { nodeCalistir } from "./kota.js";

const YOKLAMA = 3000;
const klasorYolu = (yol) => `${yol.replace(/[\\/]+$/, "")}/.herdr`;
export const dosyaYolu = (yol) => `${klasorYolu(yol)}/pano.json`;

/** Dosyanın şu anki hali; yoksa null. İzlenmeyen ya da izlemesi geride kalabilecek okumalar için. */
export async function panoOku(yol) {
  const metin = await readTextFile(dosyaYolu(yol));
  return metin === null ? null : coz(metin);
}

async function panoKomutu(yol, komut, deger) {
  const sonuc = await nodeCalistir("pano.mjs", ["--proje", yol, komut, deger]);
  if (sonuc.code !== 0) throw new Error(sonuc.stderr.trim() || m("Pano komutu çalışmadı. Yeniden dene."));
  return JSON.parse(sonuc.stdout);
}

export class PanoErisim {
  /** yollar(): gösterilecek proje klasörleri; null = proje listesi henüz yükleniyor.
   *  gorunur(): ekran ve pencere görünür mü? */
  constructor(yollar, gorunur) {
    this.yollar = yollar;
    this.gorunur = gorunur;
    this.kayitlar = new Map();
  }

  /** İzlenen projeleri seçimle eşitler. render'dan da çağrılabilir: iş sonraya bırakılır. */
  esitle(cx) {
    if (checking() || this.sirada) return;
    const yollar = this.yollar() ?? [];
    const degisti = yollar.length !== this.kayitlar.size || yollar.some((yol) => !this.kayitlar.has(yol));
    const okunacak = window()?.visible !== false && [...this.kayitlar.values()].some((k) => k.kirli);
    if (!degisti && !okunacak) return;
    this.sirada = true;
    cx.spawn(async (cx) => {
      await cx.sleep(0);
      this.sirada = false;
      // Beklerken ekran ya da pencere gizlendiyse izleme açılmaz.
      if (this.gorunur()) this.uygula(cx);
    });
  }

  uygula(cx) {
    if (window()?.visible !== false) {
      for (const kayit of this.kayitlar.values()) {
        if (!kayit.kirli) continue;
        kayit.kirli = false;
        cx.spawn((cx) => this.yukle(cx, kayit));
      }
    }
    const yollar = this.yollar() ?? [];
    for (const [yol, kayit] of this.kayitlar) {
      if (yollar.includes(yol)) continue;
      this.birak(kayit);
      this.kayitlar.delete(yol);
    }
    for (const yol of yollar) {
      if (this.kayitlar.has(yol)) continue;
      const kayit = { yol, metin: undefined, pano: null, hata: null, okundu: false, iptal: false, izleme: null, kirli: false, sira: 0 };
      this.kayitlar.set(yol, kayit);
      cx.spawn((cx) => this.izle(cx, kayit));
    }
  }

  // .herdr yoksa proje kökü izlenmez, dosya yoklanır.
  async izle(cx, kayit) {
    let izlenebilir = false;
    while (!kayit.iptal) {
      let bekleyen = null;
      // İzleme okumadan önce başlar ki aradaki yazım kaçmasın.
      if (izlenebilir) {
        try {
          kayit.izleme = watchFolder(klasorYolu(kayit.yol));
          bekleyen = kayit.izleme.then(() => true, () => false);
        } catch {
          kayit.izleme = null;
        }
      }
      // Pencere gizliyken gelen değişiklik görününce okunur (uygula).
      if (!bekleyen || window()?.visible !== false) await this.yukle(cx, kayit);
      else kayit.kirli = true;
      if (kayit.iptal) break;
      if (bekleyen) {
        if (!(await bekleyen)) await cx.sleep(YOKLAMA);
      } else if (!izlenebilir && kayit.metin != null) {
        izlenebilir = true;
      } else {
        await cx.sleep(YOKLAMA);
        izlenebilir = kayit.metin != null;
      }
    }
    kayit.izleme?.cancel();
  }

  async yukle(cx, kayit) {
    const sira = ++kayit.sira;
    let metin = null;
    let pano = null;
    let hata = null;
    try {
      metin = await readTextFile(dosyaYolu(kayit.yol));
      pano = metin === null ? null : coz(metin);
    } catch (e) {
      hata = `${e?.message ?? e}. ${m("{dosya} dosyasını düzelt.", { dosya: dosyaYolu(kayit.yol) })}`;
    }
    // Bu sırada daha yeni bir okuma başladıysa sonuç onundur.
    if (sira !== kayit.sira) return;
    if (kayit.okundu && metin === kayit.metin && hata === kayit.hata) return;
    Object.assign(kayit, { metin, pano, hata, okundu: true });
    cx.notify();
  }

  /** { durum: "yukleniyor" | "bos" | "hata" | "dolu", gorevler: [{ yol, gorev, pano }], hatalar } */
  oku() {
    const yollar = this.yollar();
    const kayitlar = (yollar ?? []).map((yol) => this.kayitlar.get(yol));
    const gorevler = kayitlar.flatMap((k) => (k?.pano?.gorevler ?? []).map((gorev) => ({ yol: k.yol, gorev, pano: k.pano })));
    const hatalar = kayitlar.filter((k) => k?.hata).map((k) => ({ yol: k.yol, mesaj: k.hata }));
    const durum = !yollar || kayitlar.some((k) => !k?.okundu) ? "yukleniyor"
      : gorevler.length ? "dolu" : hatalar.length ? "hata" : "bos";
    return { durum, gorevler, hatalar };
  }

  pano(yol) { return this.kayitlar.get(yol)?.pano ?? null; }

  /** islem: { ad, args } (pano.mjs'in izinli işlemi). Dönen adım geriAl'a verilir. */
  async degistir(cx, yol, islem) {
    const sonuc = await panoKomutu(yol, "islem", JSON.stringify(islem));
    await this.tazele(cx, yol);
    return { yol, ...sonuc };
  }

  async geriAl(cx, adim) {
    await panoKomutu(adim.yol, "geri-al", adim.kimlik);
    await this.tazele(cx, adim.yol);
  }

  async tazele(cx, yol) {
    const kayit = this.kayitlar.get(yol);
    if (kayit) await this.yukle(cx, kayit);
  }

  birak(kayit) {
    kayit.iptal = true;
    kayit.izleme?.cancel();
  }

  kapat() {
    for (const kayit of this.kayitlar.values()) this.birak(kayit);
    this.kayitlar.clear();
  }
}
