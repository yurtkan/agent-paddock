import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, Button, ScrollHandle } from "gpui-base";
import { checking } from "herdr";
import { ara } from "../cekirdek/hiz.js";
import { PanoErisim } from "../ortak/pano.js";
import { EKRANLAR, ekranaGit, listeDurumu, projeSec, projeler } from "../ortak/proje.js";
import { yerelTumAjanlar } from "../ortak/yanit.js";
import { ajanaGit, araKapandi, araKapat, goreveGit } from "../ortak/git.js";
import { renk } from "../ortak/tema.js";
import { baslik } from "../ortak/parcalar.js";

export default class Ara {
  constructor(_view, props) { this.p = props; }

  init(cx) {
    this.secili = 0;
    this.girdi = InputState.new({ placeholder: "Ekran, proje, görev veya ajan ara" });
    this.kaydir = ScrollHandle.new();
    this.odak = cx.focus_handle();
    this.erisim = new PanoErisim(() => listeDurumu() === "loading" ? null : projeler().map((p) => p.yol), () => true);
    this.girdi.on("change", (_e, cx) => {
      this.secili = 0;
      this.kaydir.scroll_to_item(0);
      cx.notify();
    });
    this.girdi.on("submit", (_e, cx) => {
      const liste = this.sonuclar();
      this.git(liste[Math.min(this.secili, liste.length - 1)], cx);
    });
    if (checking()) return;
    this.erisim.esitle(cx);
    this.girdi.focus();
    cx.timer.after(0, () => this.girdi.focus());
  }

  close() {
    this.erisim.kapat();
    araKapandi(this.p.overlay);
  }

  sonuclar() {
    const projelerListe = projeler();
    const projeAdlari = new Map(projelerListe.map((p) => [p.yol, p.ad]));
    const spaceProjeleri = new Map(projelerListe.flatMap((p) => p.spaceler.map((id) => [id, p])));
    return ara([
      ...EKRANLAR.map(([ekran, ad]) => ({ ad, alt: "Ekran", git: () => ekranaGit(ekran) })),
      { ad: "Tüm projeler", alt: "Proje", git: () => projeSec(null) },
      ...projelerListe.map(({ yol, ad }) => ({ ad, alt: "Proje", es: yol, git: () => projeSec(yol) })),
      ...this.erisim.oku().gorevler.map(({ yol, gorev }) => ({
        ad: `T-${gorev.no} ${gorev.ad}`, alt: `Görev · ${projeAdlari.get(yol) ?? yol}`,
        es: `T${gorev.no} T ${gorev.no}`, git: () => goreveGit(yol, gorev.no),
      })),
      ...yerelTumAjanlar().map((a) => {
        const p = spaceProjeleri.get(a.space);
        return {
          ad: a.pane_name || a.title || a.name || a.program?.name || a.address,
          alt: `Ajan · ${p?.ad ?? a.space_name ?? "Terminal"} · ${a.address}`,
          es: a.program?.name, git: () => ajanaGit(p?.yol ?? null, a.address),
        };
      }),
    ], this.girdi.value());
  }

  git(sonuc, cx) {
    if (!sonuc) return;
    try {
      sonuc.git();
      araKapat(this.p.overlay);
    } catch (e) {
      this.hata = String(e?.message ?? e);
      cx.notify();
    }
  }

  tus(e, cx) {
    if (e.key === "escape") {
      cx.stop_propagation();
      araKapat(this.p.overlay);
    } else if (e.key === "down" || e.key === "up") {
      const n = this.sonuclar().length;
      cx.stop_propagation();
      if (!n) return;
      this.secili = (Math.min(this.secili, n - 1) + (e.key === "down" ? 1 : n - 1)) % n;
      this.kaydir.scroll_to_item(this.secili);
      cx.notify();
    }
  }

  render(cx) {
    this.erisim.esitle(cx);
    const t = renk();
    const sonuclar = this.sonuclar();
    const { durum, hatalar } = this.erisim.oku();
    return v_flex().id("ara").track_focus(this.odak).size_full().p(16).gap(8).bg(t.popover).text_color(t.foreground)
      .on_key_down((e, cx) => this.tus(e, cx))
      .child(baslik("Ara ve git"))
      .child(div().px(8).py(4).rounded(4).border_1().border_color(t.border).child(Input.new(this.girdi).w_full()))
      .child(v_flex().id("ara-sonuclar").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.kaydir)
        .children(sonuclar.map((s, i) => Button.new(`ara-${i}`).h(36).flex().flex_none().items_center().gap(8).px(8).rounded(4)
          .bg(i === this.secili ? t.selected : t.popover).hover((el) => el.bg(t.hover))
          .on_click((_e, cx) => this.git(s, cx))
          .child(div().flex_1().truncate().child(s.ad))
          .child(div().max_w(200).truncate().text_size(13).text_color(t.muted).child(s.alt))))
        .when(!sonuclar.length, (el) => el.child(div().p(8).text_color(t.muted)
          .child(durum === "yukleniyor" ? "Panolar okunuyor…" : "Eşleşme bulunamadı."))))
      .when(Boolean(this.hata || hatalar.length), (el) => el.child(div().text_color(t.blocked)
        .child(this.hata ?? hatalar[0].mesaj)));
  }
}
