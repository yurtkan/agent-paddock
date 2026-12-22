import { div, PathBuilder } from "gpui-kit";
import { v_flex } from "gpui-base";
import { haftalikNoktalar, tahmin } from "../cekirdek/kota.js";
import { yenilenmeGecti } from "../cekirdek/sure.js";
import { kotaIzle } from "../ortak/kota-veri.js";
import { kotaBasligi, kotaIcerigi, kotaNotu } from "../ortak/kota-gorunum.js";
import { baslik } from "../ortak/parcalar.js";
import { OLCU, renk } from "../ortak/tema.js";

function haftalikGrafik(aracId, hafta, gecmis, olcum, simdi) {
  if (!hafta) return kotaNotu("Haftalık pencere verisi yok.");
  if (!Number.isFinite(hafta.yenilenme)) return kotaNotu("Geçmiş birikiyor.");
  const noktalar = haftalikNoktalar(gecmis, aracId, hafta, olcum);
  if (noktalar.length < 2 || noktalar.at(-1)[0] !== olcum) return kotaNotu("Geçmiş birikiyor.");

  const baslangic = hafta.yenilenme - hafta.pencereDk * 60_000;
  const gecti = yenilenmeGecti(hafta.yenilenme, simdi);
  const ongoru = gecti ? null : tahmin(hafta, olcum);
  const sonTahmin = ongoru?.tahminYuzde ?? null;
  const t = renk();
  const renkCizgi = !gecti && (ongoru.asiyor || hafta.yuzde > 80) ? t.blocked : t.accent;
  const boy = 96;
  const ustSinir = Math.max(110, sonTahmin ?? 0);
  const x = (zaman) => `${2 + 96 * (zaman - baslangic) / (hafta.yenilenme - baslangic)}%`;
  const satir = (yuzde) => 96 - 92 * yuzde / ustSinir;
  const y = (yuzde) => `${satir(yuzde)}%`;
  const ciz = (yol, renk) => window.paint_path(yol.build(), renk).absolute().top(0).left(0).size_full();
  const sinir = PathBuilder.stroke(1).move_to("2%", y(100)).line_to("98%", y(100));
  const [ilkZaman, ilkYuzde] = noktalar[0];
  const gercek = PathBuilder.stroke(2).move_to(x(ilkZaman), y(ilkYuzde));
  for (const [zaman, yuzde] of noktalar.slice(1)) gercek.line_to(x(zaman), y(yuzde));

  const grafik = div().relative().h(boy).w_full().bg(t.surface).rounded(4)
    .accessibility_label(`Haftalık kullanım grafiği. Son ölçüm %${Math.round(hafta.yuzde)}. Sınır %100.`)
    .child(ciz(sinir, t.muted)).child(ciz(gercek, renkCizgi));
  if (sonTahmin !== null) {
    const kesik = PathBuilder.stroke(2).dash_array([6, 4])
      .move_to(x(olcum), y(hafta.yuzde)).line_to(x(hafta.yenilenme), y(sonTahmin));
    grafik.child(ciz(kesik, renkCizgi));
  }
  grafik.child(kotaNotu("Sınır %100").absolute().left(8).top(boy * satir(100) / 100 - 8)
    .line_height("16px").px(4).bg(t.surface));
  return v_flex().gap(8).pt(8).child(baslik(gecti ? "Haftalık geçmiş" : "Haftalık tahmin")).child(grafik)
    .when(sonTahmin !== null, (el) => el.child(kotaNotu(`Tahmin %${Math.round(sonTahmin)}`, ongoru.asiyor)));
}

export default class Kullanim {
  init(cx) { kotaIzle(cx, "kullanim"); }

  render() {
    return v_flex().id("kullanim").size_full().overflow_y_scrollbar().gap(16).p(OLCU.bosluk)
      .on_size_change(({ width }, cx) => {
        const sutun = width >= 800;
        if (sutun === this.sutun) return;
        this.sutun = sutun;
        cx.notify();
      })
      .child(kotaBasligi("kullanim", "Kullanılan sınırlar"))
      .child(kotaIcerigi(Date.now(), false, haftalikGrafik, this.sutun));
  }
}
