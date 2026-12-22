// Panodaki sorunun yanıtlanması (Görevler ve Genel bakış). Soru, ancak yanıt bağlı ajana
// ulaştıysa silinir. Yanıt asla bir kabuğa yazılmaz.
import { m } from "../cekirdek/dil.js";
import { randomUUID } from "crypto";
import { agents, hc, panes, setShared, shared, spaces, terminals } from "herdr";
import { ajanTerminali } from "../cekirdek/alt.js";
import { programAraci, projede, tumAjanlar } from "../cekirdek/ozet.js";
import { panoOku } from "./pano.js";
import { projeBul, yerelSpaceler } from "./proje.js";

// Gönderilmiş ama panoya işlenememiş yanıtlar. İki ekran ortak görür.
const GONDERILEN = "agent-paddock.gonderilen";

// "hc send" izin bekleyen ajana yazmayı reddeder; zorlanmaz.
export const IZINDE = "Ajan izin penceresinde bekliyor. Terminalde yanıtla.";

// Süren gönderimler: { anahtar: { sahip, zaman } }. Yalnızca sahibi bırakır. Kayıt kalıcı olduğundan,
// uygulama gönderim sürerken kapanırsa kilit süresi dolunca geçersiz sayılır.
const KILIT = "agent-paddock.yanitKilidi";
const KILIT_SURESI = 90_000;
// "hc send" yarım taslağı bekleyebilir; kilit süresinden kısa olmalı.
const GONDERIM_SINIRI = 30_000;

// Zaman aşımına uğrayan gönderimler: { anahtar: "uyar" | "gonder" }.
const BELIRSIZ = "agent-paddock.yanitBelirsiz";
const belirsizYaz = (anahtar, durum) => {
  const { [anahtar]: _, ...kalan } = shared(BELIRSIZ) ?? {};
  setShared(BELIRSIZ, durum ? { ...kalan, [anahtar]: durum } : kalan);
};

/** Bu bilgisayarın bütün ajanları, bölmesiz alt ajanlar dahil. space: zincirdeki ilk yerleşik
 *  (bölmesi olan) terminalinki. */
export function yerelTumAjanlar() {
  const sekmeler = new Map(spaces().flatMap((s) => s.tabs.map((t) => [t.id, s.id])));
  const bolmeler = new Map(panes().filter((p) => p.terminal && sekmeler.has(p.tab)).map((p) => [p.terminal, sekmeler.get(p.tab)]));
  const yerel = new Set(yerelSpaceler().map((s) => s.id));
  return tumAjanlar(agents(), terminals(), bolmeler).filter((a) => yerel.has(a.space));
}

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
  yerelTumAjanlar().filter((a) => projede(a, projeBul(yol)?.spaceler) && ajanBul(a.address));

/** Bu adresteki canlı ajan, yalnızca bu projedeyse; yoksa null. Kayıtta açılacak terminal ("ac") vardır. */
export const projeAjani = (yol, adres) =>
  (adres && projeAjanTerminalleri(yol).find((a) => a.address === adres)) || null;

export function bagliAjanDurumu(yol, adres) {
  if (!ajanBul(adres)) return null;
  return projeAjani(yol, adres) ? "proje" : "baska";
}

function hedefUygun(adres, yol, gorev) {
  const arac = programAraci(projeAjani(yol, adres)?.program);
  return Boolean(arac) && (arac === gorev.yazan?.arac || arac === gorev.denetleyen?.arac);
}

/**
 * erisim: ortak/pano.js PanoErisim. gorev.soru dolu olmalı.
 * Başarıda { adres, adim } döner (adim, erisim.geriAl içindir). Gönderilemezse gösterilecek
 * metinle hata verir; pano değişmez. Aynı soruya iki ekrandan aynı anda tek gönderim yapılır.
 * beklenen (isteğe bağlı): kullanıcının gördüğü ajan; hedef artık o değilse gönderilmez.
 */
export async function soruYanitla(cx, erisim, yol, gorev, metin, beklenen) {
  const anahtar = JSON.stringify([yol, gorev.no, gorev.soru.zaman]);
  // Kilit ilk await'ten önce, eşzamanlı alınır.
  if (Date.now() - (shared(KILIT)?.[anahtar]?.zaman ?? -Infinity) < KILIT_SURESI) throw new Error(m("Bu soruya yanıt zaten gönderiliyor."));
  const sahip = randomUUID();
  setShared(KILIT, { ...shared(KILIT), [anahtar]: { sahip, zaman: Date.now() } });
  try {
    return await gonder(cx, erisim, yol, gorev, metin, anahtar, beklenen);
  } finally {
    const { [anahtar]: tutan, ...kalan } = shared(KILIT) ?? {};
    if (tutan?.sahip === sahip) setShared(KILIT, kalan);
  }
}

async function gonder(cx, erisim, yol, gorev, metin, anahtar, beklenen) {
  const { zaman, metin: soruMetni } = gorev.soru;
  // Göndermeden hemen önce pano yeniden okunur.
  const guncel = (await panoOku(yol))?.gorevler.find((g) => g.no === gorev.no);
  if (guncel?.soru?.zaman !== zaman || guncel.soru.metin !== soruMetni) throw new Error(m("Soru değişti. Yeni soruyu okuyup yanıtla."));

  let adres = shared(GONDERILEN)?.[anahtar];
  if (!adres) {
    adres = guncel.soru.ajan ?? guncel.yazanAjan ?? null;
    if (beklenen !== undefined && adres !== beklenen) throw new Error(m("Görev başka ajana geçti. Yanıt gönderilmedi."));
    if (shared(BELIRSIZ)?.[anahtar] === "uyar") {
      belirsizYaz(anahtar, "gonder");
      throw new Error(m("Yanıt gitmiş olabilir. Yine de göndermek için yeniden tıkla."));
    }
    if (!hedefUygun(adres, yol, guncel)) throw new Error(m("Ajan artık açık değil. Yanıt gönderilmedi."));
    if (projeAjani(yol, adres).status === "blocked") throw new Error(m(IZINDE));
    // "--": "-" ile başlayan yanıt seçenek sanılmasın.
    const sonuc = await Promise.race([hc(["send", "--", adres, metin]), cx.sleep(GONDERIM_SINIRI).then(() => null)]);
    if (!sonuc) {
      belirsizYaz(anahtar, "uyar");
      throw new Error(m("Yanıt gitmiş olabilir, terminali kontrol et."));
    }
    // 9: hc ajanı izin penceresinde buldu (durum gönderim sırasında değişmiş olabilir).
    if (sonuc.code === 9) throw new Error(m(IZINDE));
    if (sonuc.code !== 0) {
      throw new Error(m("Yanıt gönderilemedi ({neden}). Ajanı kontrol edip yeniden dene.", { neden: sonuc.stderr.trim() || `hc ${sonuc.code}` }));
    }
    setShared(GONDERILEN, { ...shared(GONDERILEN), [anahtar]: adres });
    belirsizYaz(anahtar, null);
  }

  let adim;
  try {
    adim = await erisim.degistir(cx, yol, { ad: "yanitlaSoru", args: [gorev.no, zaman, soruMetni] });
  } catch (e) {
    throw new Error(`${m("Yanıt gönderildi ama pano yazılamadı. Yeniden denersen yalnızca pano yazılır.")} ${e?.message ?? e}`);
  }
  const { [anahtar]: _, ...kalan } = shared(GONDERILEN) ?? {};
  setShared(GONDERILEN, kalan);
  return { adres, adim };
}
