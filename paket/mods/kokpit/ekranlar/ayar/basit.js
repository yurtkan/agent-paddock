// Kokpit ayarlarının tek seçimlik sekmeleri.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { kokpitAyar, kokpitAyarYaz } from "../../ortak/ayarlar.js";
import { anahtar } from "../../ortak/parcalar.js";
import { renk } from "../../ortak/tema.js";

export const secim = (id, ad, secenekler, secili, yaz) => v_flex().flex_none().gap(4)
  .child(div().text_size(13).text_color(renk().muted).child(ad))
  .child(anahtar(id, secenekler, secili, (deger, cx) => {
    yaz(deger);
    cx.notify();
  }));

export class GenelSekme {
  ciz() {
    return secim("ayar-acilis", "Açılışta", [["son", "Son ekran"], ["genel", "Genel bakış"]], kokpitAyar().acilis,
      (acilis) => kokpitAyarYaz({ acilis }));
  }
}

export class BildirimSekmesi {
  ciz() {
    return secim("ayar-bildirim", "Bildirim kartları", [["goster", "Göster"], ["gizle", "Gösterme"]],
      kokpitAyar().bildirim ? "goster" : "gizle", (deger) => kokpitAyarYaz({ bildirim: deger === "goster" }));
  }
}

export class OfisSekmesi {
  ciz() {
    return secim("ayar-hareket", "Ofis hareketleri", [["acik", "Açık"], ["kapali", "Kapalı"]],
      kokpitAyar().ofisHareket ? "acik" : "kapali", (deger) => kokpitAyarYaz({ ofisHareket: deger === "acik" }));
  }
}
