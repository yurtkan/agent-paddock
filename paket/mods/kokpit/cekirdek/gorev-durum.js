// Görevin aşama ve sorusundan çıkan ortak kararlar. Saf.

const ONAY_SECENEKLERI = ["Onayla", "Approve"];

/** Gerçek onay isteği: denetimden gelir ve izin ya da ara soru değildir.
 *  Soru varsa onay olduğu açıkça işaretlidir (pano.mjs sor --onay); işaretsiz eski kayıtta
 *  seçeneklerden biri tam "Onayla" ya da "Approve" olmalı. Sorusuz bekleyiş (Bana gönder) de onaydır. */
export const onayBekliyor = (gorev) => gorev.asama === "bekliyor" && gorev.oncekiAsama === "denetim" &&
  (!gorev.soru || (gorev.soru.onay ?? gorev.soru.secenekler.some((s) => ONAY_SECENEKLERI.includes(s))) === true);

/** Bölünmüş görünümdeki terminalin aday ajan adresleri, öncelik sırasıyla.
 *  Soru varsa yalnızca soran; yoksa yazan, sonra denetleyen. */
export const terminalAdaylari = (gorev) => (gorev.soru
  ? [gorev.soru.ajan ?? gorev.yazanAjan]
  : [gorev.yazanAjan, gorev.denetleyenAjan]).filter(Boolean);

/** Bölünmüş görünümün ajanı: seçili kartın ajanı, yoksa ilk bekleyen, yoksa çalışan ilk görev ajanı.
 *  Listeler seçili projeye süzülmüş gelir. ajan(yol, adres): o projede açık ajan ya da null. */
export function bolunmusAjani({ kart, bekleyenler, gorevler, ajan }) {
  const ilk = (yol, adresler) => adresler.map((adres) => ajan(yol, adres)).find(Boolean);
  const secilen = kart && ilk(kart.yol, terminalAdaylari(kart.gorev));
  if (secilen) return secilen;
  for (const b of bekleyenler) {
    const a = b.tur === "soru" ? ilk(b.yol, terminalAdaylari(b.gorev)) : b.ajan;
    if (a) return a;
  }
  for (const { yol, gorev } of gorevler) {
    if (gorev.asama === "bitti") continue;
    const a = [gorev.yazanAjan, gorev.denetleyenAjan].map((adres) => ajan(yol, adres)).find((x) => x?.status === "working");
    if (a) return a;
  }
  return null;
}

/** Bölünmüş terminalin adımı. Ajan bloğu genel odağı çizer: odak başka ajandaysa hiçbir şey
 *  gösterilmez. null odak "bilinmiyor" demektir (blok gizliyken). Odak yalnız hedef ya da görülen
 *  odak değişince istenir. goster: gösterilecek adres ya da null. */
export function terminalKarari(hedef, odakta, oncekiHedef, oncekiOdak) {
  const baska = Boolean(hedef) && odakta !== hedef;
  return {
    odakla: baska && (hedef !== oncekiHedef || odakta !== oncekiOdak),
    goster: hedef && (odakta === null || odakta === hedef) ? hedef : null,
  };
}
