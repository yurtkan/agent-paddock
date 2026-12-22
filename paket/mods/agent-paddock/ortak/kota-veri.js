// İki parça aynı okuma kilidini ve anlık görüntüyü kullanır.
import { m } from "../cekirdek/dil.js";
import { checking, knownAgents, setShared, shared, window } from "herdr";
import { kotaGecmisiEkle } from "../cekirdek/kota.js";
import { etkinEkran } from "./proje.js";
import { kotaOku } from "./kota.js";

const ANAHTAR = "agent-paddock.kota";
const GECMIS = "agent-paddock.kota.gecmis";
const OKUMA_ARALIGI = 60_000;
let okuma = null;
let sonDeneme = -Infinity;

export const kotaVerisi = () => shared(ANAHTAR) ?? {};
const okumaGecerli = (istek, simdi) => istek === okuma && simdi - istek.baslangic < OKUMA_ARALIGI;
export const kotaOkunuyor = (simdi = Date.now()) => Boolean(okuma && okumaGecerli(okuma, simdi));

function gorunuyor(ekran) {
  return window()?.visible === true && etkinEkran() === ekran;
}

function gecmisOku() {
  try {
    const veri = JSON.parse(localStorage.getItem(GECMIS));
    return Array.isArray(veri) ? veri : [];
  } catch {
    return [];
  }
}

export async function kotaYenile(ekran, elle = false) {
  if (checking() || !gorunuyor(ekran)) return;
  const simdi = Date.now();
  if (kotaOkunuyor(simdi)) return;
  if (!elle && simdi - sonDeneme < OKUMA_ARALIGI) return;
  sonDeneme = simdi;
  const istek = { baslangic: simdi };
  okuma = istek;
  const onceki = kotaVerisi();
  try {
    setShared(ANAHTAR, { ...onceki, deneme: simdi });
    const [sonuc, programlar] = await Promise.all([
      kotaOku(),
      knownAgents().catch(() => null),
    ]);
    if (!okumaGecerli(istek, Date.now())) return;
    if (!Number.isFinite(sonuc?.okundu) || !Array.isArray(sonuc.araclar)) {
      throw new Error(m("Kota kaydı geçersiz. Agent Paddock kurulumunu kontrol et."));
    }
    const eskiGecmis = onceki.gecmis ?? gecmisOku();
    const gecmis = kotaGecmisiEkle(eskiGecmis, sonuc);
    const araclar = sonuc.araclar.map((arac) => {
      const kayit = onceki.araclar?.find((a) => a.id === arac.id);
      const kurulu = programlar?.find((p) =>
        p.key === arac.id || p.run?.[0] === arac.id || (arac.id === "agy" && p.key === "antigravity"))?.installed;
      const sonIyi = arac.durum === "tamam" ? { ...arac, okundu: sonuc.okundu } : kayit?.sonIyi ?? null;
      return { ...arac, kurulu: kurulu ?? kayit?.kurulu ?? null, sonIyi };
    });

    let gecmisHatasi = null;
    try {
      // Her kopya kendi yerel deposunu da güncel tutar.
      if (gecmis.length) {
        const metin = JSON.stringify(gecmis);
        if (localStorage.getItem(GECMIS) !== metin) localStorage.setItem(GECMIS, metin);
      }
    } catch {
      gecmisHatasi = m("Haftalık geçmiş diske yazılamadı.");
    }
    setShared(ANAHTAR, { araclar, gecmis, gecmisHatasi, deneme: simdi, hata: null });
  } catch (hata) {
    if (!okumaGecerli(istek, Date.now())) return;
    setShared(ANAHTAR, { ...onceki, deneme: simdi, hata: String(hata?.message ?? hata) });
  } finally {
    if (okuma === istek) okuma = null;
  }
}

export function kotaIzle(cx, ekran) {
  if (checking()) return;
  let sonDakika;
  const guncelle = (cx) => {
    if (!gorunuyor(ekran)) return;
    const dakika = Math.floor(Date.now() / OKUMA_ARALIGI);
    if (dakika !== sonDakika) {
      sonDakika = dakika;
      cx.notify();
    }
    void kotaYenile(ekran);
  };
  cx.timer.after(0, guncelle);
  cx.timer.every(1000, guncelle);
}
