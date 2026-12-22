// Kokpit ayarlarının tek seçimlik sekmeleri.
import { dilAyarla, m } from "../../cekirdek/dil.js";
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
    // Dil adları çevrilmez: her dil kendi adıyla görünür.
    return v_flex().flex_none().gap(12)
      .child(secim("ayar-dil", "Language / Dil", [["en", "English"], ["tr", "Türkçe"]], kokpitAyar().dil, (dil) => {
        kokpitAyarYaz({ dil });
        dilAyarla(dil);
      }))
      .child(secim("ayar-acilis", m("Açılışta"), [["son", m("Son ekran")], ["genel", m("Genel bakış")]], kokpitAyar().acilis,
        (acilis) => kokpitAyarYaz({ acilis })));
  }
}

export class BildirimSekmesi {
  ciz() {
    return secim("ayar-bildirim", m("Bildirim kartları"), [["goster", m("Göster")], ["gizle", m("Gösterme")]],
      kokpitAyar().bildirim ? "goster" : "gizle", (deger) => kokpitAyarYaz({ bildirim: deger === "goster" }));
  }
}

export class OfisSekmesi {
  ciz() {
    return secim("ayar-hareket", m("Ofis hareketleri"), [["acik", m("ayar|Açık")], ["kapali", m("Kapalı")]],
      kokpitAyar().ofisHareket ? "acik" : "kapali", (deger) => kokpitAyarYaz({ ofisHareket: deger === "acik" }));
  }
}
