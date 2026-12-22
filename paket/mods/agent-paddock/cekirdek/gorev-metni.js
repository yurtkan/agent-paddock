// Göreve başlayan ya da devam eden ajana giden metin. Saf.
// dil: proje ayarındaki ajan dili; arayüz dili bu metni etkilemez.
import { panoDurumu } from "./devam.js";
import { mDil } from "./dil.js";

/** komut: "node <pano.mjs> --proje <yol>". talimat kullanıcının metnidir, çevrilmez. */
export function gorevMetni({ dil, komut, yol, gorev, rol, devam, pano, surdurulen, kaydedilecek, talimat }) {
  return [
    mDil(dil, "Görev T-{no}: {ad}", { no: gorev.no, ad: gorev.ad }),
    gorev.olcut.length ? `${mDil(dil, "Kabul ölçütleri:")}\n${gorev.olcut.map((o) => `- ${o.ad}`).join("\n")}` : "",
    mDil(dil, "Proje klasörü: {yol}", { yol }),
    mDil(dil, "Pano komutu: {komut} <komut>", { komut }),
    mDil(dil, "Kurallar:"),
    mDil(dil, "- Başlayınca: {komut}", { komut: `${komut} bagla ${gorev.no} ${rol}` }),
    mDil(dil, "- Oturum kimliğin kesin olarak biliniyorsa bağlandıktan sonra kaydet: {komut}",
      { komut: `${komut} oturum ${gorev.no} ${rol} ${kaydedilecek ?? mDil(dil, "<oturum-kimliği>")}` }),
    !devam && rol === "yazan" ? mDil(dil, "- Ardından: {komut}", { komut: `${komut} tasi ${gorev.no} yapiliyor` }) : "",
    devam && gorev.soru ? mDil(dil, "- Bekleyen soru sana aitse gerekirse kendi terminalinden yeniden kaydet.") : "",
    mDil(dil, "- Soru sorman gerekirse: {komut} (sonra yanıtı bekle)", { komut:
      `${komut} sor ${gorev.no} "${mDil(dil, "soru")}" --aciklama "${mDil(dil, "kısa gerekçe")}" --secenek "${mDil(dil, "Evet")}" --secenek "${mDil(dil, "Hayır")}"` }),
    rol === "yazan" ? mDil(dil, "- İş bitince: {komut}", { komut: `${komut} tasi ${gorev.no} denetim` }) : "",
    rol === "denetleyen" ? mDil(dil, "- Denetim geçtiyse onay iste: {komut}", { komut:
      `${komut} sor ${gorev.no} "${mDil(dil, "Onaylıyor musun?")}" --onay --secenek "${mDil(dil, "Onayla")}" --secenek "${mDil(dil, "Geri gönder")}"` }) : "",
    mDil(dil, "- pano.json dosyasını elle düzenleme."),
    devam && !surdurulen ? panoDurumu(gorev, pano, dil) : "",
    talimat ? `${mDil(dil, "Proje talimatı:")}\n${talimat}` : "",
  ].filter(Boolean).join("\n");
}
