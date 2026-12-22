// Panodaki sorunun yanıtlanması (Görevler ve Genel bakış). Soru, ancak yanıt bağlı ajana
// ulaştıysa silinir. Yanıt asla bir kabuğa yazılmaz.
import { agents, hc, panes, setShared, shared, spaces, terminals } from "herdr";
import { ajanTerminali } from "../cekirdek/alt.js";
import { programAraci, tumAjanlar } from "../cekirdek/ozet.js";
import { panoOku } from "./pano.js";
import { projeBul, yerelSpaceler } from "./proje.js";

// Gönderilmiş ama panoya işlenememiş yanıtlar. İki ekran ortak görür.
const GONDERILEN = "kokpit.gonderilen";

// Süren gönderimler: { anahtar: başlangıç zamanı }. Kayıt kalıcı olduğundan eskisi yok sayılır.
const KILIT = "kokpit.yanitKilidi";
const KILIT_SINIRI = 60_000;

/** Bu bilgisayarın bütün ajanları, bölmesiz alt ajanlar dahil. space: zincirdeki ilk yerleşik
 *  (bölmesi olan) terminalinki. */
export function yerelTumAjanlar() {
  const sekmeler = new Map(spaces().flatMap((s) => s.tabs.map((t) => [t.id, s.id])));
  const bolmeler = new Map(panes().filter((p) => p.terminal && sekmeler.has(p.tab)).map((p) => [p.terminal, sekmeler.get(p.tab)]));
  const yerel = new Set(yerelSpaceler().map((s) => s.id));
  return tumAjanlar(agents(), terminals(), bolmeler).filter((a) => yerel.has(a.space));
}

const projede = (ajan, yol) => Boolean(projeBul(yol)?.spaceler.includes(ajan.space));

// agents() bölmesiz alt ajanları saymaz; canlılık terminals()'tan okunur, adlar varsa agents()'tan.
const kayit = (t) => agents().find((a) => a.address === t.address)
  ?? { address: t.address, status: t.status, program: t.program, pane_name: t.name };

/** Bu adresteki canlı ajan ya da null. */
export function ajanBul(adres) {
  const t = adres && terminals().find((x) => x.address === adres);
  return ajanTerminali(t) ? kayit(t) : null;
}

/** Projenin canlı ajanları, alt ajanlar dahil. */
export const projeAjanTerminalleri = (yol) =>
  yerelTumAjanlar().filter((a) => projede(a, yol) && ajanBul(a.address));

function hedefUygun(adres, yol, gorev) {
  const arac = programAraci(ajanBul(adres)?.program);
  return Boolean(arac) && (arac === gorev.yazan?.arac || arac === gorev.denetleyen?.arac) &&
    yerelTumAjanlar().some((a) => a.address === adres && projede(a, yol));
}

/**
 * erisim: ortak/pano.js PanoErisim. gorev.soru dolu olmalı.
 * Başarıda { adres, adim } döner (adim, erisim.geriAl içindir). Gönderilemezse gösterilecek
 * metinle hata verir; pano değişmez. Aynı soruya iki ekrandan aynı anda tek gönderim yapılır.
 */
export async function soruYanitla(cx, erisim, yol, gorev, metin) {
  const anahtar = JSON.stringify([yol, gorev.no, gorev.soru.zaman]);
  // Kilit ilk await'ten önce, eşzamanlı alınır.
  if (Date.now() - (shared(KILIT)?.[anahtar] ?? -Infinity) < KILIT_SINIRI) throw new Error("Bu soruya yanıt zaten gönderiliyor.");
  setShared(KILIT, { ...shared(KILIT), [anahtar]: Date.now() });
  try {
    return await gonder(cx, erisim, yol, gorev, metin, anahtar);
  } finally {
    const { [anahtar]: _, ...kalan } = shared(KILIT) ?? {};
    setShared(KILIT, kalan);
  }
}

async function gonder(cx, erisim, yol, gorev, metin, anahtar) {
  const { zaman, metin: soruMetni } = gorev.soru;
  // Göndermeden hemen önce pano yeniden okunur.
  const guncel = (await panoOku(yol))?.gorevler.find((g) => g.no === gorev.no);
  if (guncel?.soru?.zaman !== zaman || guncel.soru.metin !== soruMetni) throw new Error("Soru değişti. Yeni soruyu okuyup yanıtla.");

  let adres = shared(GONDERILEN)?.[anahtar];
  if (!adres) {
    adres = guncel.soru.ajan ?? guncel.yazanAjan;
    if (!hedefUygun(adres, yol, guncel)) throw new Error("Ajan artık açık değil. Yanıt gönderilmedi.");
    // "--": "-" ile başlayan yanıt seçenek sanılmasın.
    const sonuc = await hc(["send", "--", adres, metin]);
    if (sonuc.code !== 0) {
      throw new Error(`Yanıt gönderilemedi (${sonuc.stderr.trim() || `hc ${sonuc.code}`}). Ajanı kontrol edip yeniden dene.`);
    }
    setShared(GONDERILEN, { ...shared(GONDERILEN), [anahtar]: adres });
  }

  let adim;
  try {
    adim = await erisim.degistir(cx, yol, { ad: "yanitlaSoru", args: [gorev.no, zaman, soruMetni] });
  } catch (e) {
    throw new Error(`Yanıt gönderildi ama pano yazılamadı. Yeniden denersen yalnızca pano yazılır. ${e?.message ?? e}`);
  }
  const { [anahtar]: _, ...kalan } = shared(GONDERILEN) ?? {};
  setShared(GONDERILEN, kalan);
  return { adres, adim };
}
