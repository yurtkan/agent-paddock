import { m } from "../cekirdek/dil.js";
import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, Button, ScrollHandle } from "gpui-base";
import { checking } from "herdr";
import { ara } from "../cekirdek/hiz.js";
import { PanoErisim } from "../ortak/pano.js";
import { EKRANLAR, ekranaGit, listeDurumu, projeSec, projeler, seciliProje, yeniProjeAc } from "../ortak/proje.js";
import { ayarAc, MENU_ALT } from "../ortak/ayarlar.js";
import { yerelTumAjanlar } from "../ortak/yanit.js";
import { ajanaGit, araCanli, araKapandi, araKapat, goreveGit } from "../ortak/git.js";
import { DURUM_AD, renk } from "../ortak/tema.js";
import { ajanAdi, ajanDurumu, camPencere, camAlan, camSatir, hap, kose } from "../ortak/parcalar.js";

const ASAMA_AD = { plan: "Plan", yapiliyor: "Yapılıyor", denetim: "Denetim", bekliyor: "Seni bekliyor", bitti: "Bitti" };

// Aramadan seçilen proje Görevler'de açılır.
const projeAc = (yol) => {
  projeSec(yol);
  ekranaGit("gorevler");
};

export default class Ara {
  constructor(_view, props) { this.p = props; }

  init(cx) {
    this.secili = 0;
    this.girdi = InputState.new({ placeholder: m("Proje, ajan, görev veya ekran ara") });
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
    araCanli(this.p.overlay);
    this.erisim.esitle(cx);
    this.girdi.focus();
    cx.timer.after(0, () => this.girdi.focus());
    // Ajan adları sonradan gelebiliyor.
    cx.timer.every(500, (cx) => {
      araCanli(this.p.overlay);
      cx.notify();
    });
  }

  close() {
    this.erisim.kapat();
    araKapandi(this.p.overlay);
  }

  sonuclar() {
    const projelerListe = projeler();
    const secili = seciliProje();
    const projeAdlari = new Map(projelerListe.map((p) => [p.yol, p.ad]));
    const spaceProjeleri = new Map(projelerListe.flatMap((p) => p.spaceler.map((id) => [id, p])));
    const liste = ara([
      ...EKRANLAR.map(([ekran, ad]) => ({ ad: m(ad), alt: m("Ekran"), es: `${ad} ${m(ad)}`, git: () => ekranaGit(ekran) })),
      { ad: m("Tüm projeler"), alt: m("Proje"), git: () => projeAc(null) },
      ...projelerListe.map(({ yol, ad }) => ({ ad, alt: m("Proje"), es: yol, git: () => projeAc(yol) })),
      ...yerelTumAjanlar().map((a) => {
        const p = spaceProjeleri.get(a.space);
        const durum = ajanDurumu(a.address, a.status);
        return {
          bekliyor: durum === "blocked",
          ad: ajanAdi(a),
          alt: m("Ajan, {durum}", { durum: m(DURUM_AD[durum] ?? "Açık") }), proje: p?.ad ?? a.space_name ?? "Terminal",
          es: `${a.program?.name ?? ""} ${a.address} ${p?.ad ?? ""}`, git: () => ajanaGit(p?.yol ?? null, a.address),
        };
      }),
      ...this.erisim.oku().gorevler.map(({ yol, gorev }) => ({
        ad: `T-${gorev.no} ${gorev.ad}`,
        alt: m("Görev, {asama}", { asama: m(ASAMA_AD[gorev.asama] ?? gorev.asama) }), bekliyor: gorev.asama === "bekliyor",
        proje: projeAdlari.get(yol) ?? yol,
        es: `T${gorev.no} T ${gorev.no} ${projeAdlari.get(yol) ?? yol}`, git: () => goreveGit(yol, gorev.no),
      })),
      // Açılan pencere arama penceresinin üstünde kalmasın diye önce arama kapanır (once).
      { ad: m("Yeni proje ekle"), es: "Yeni proje ekle", alt: m("İşlem"), once: true, git: () => yeniProjeAc() },
      ...MENU_ALT.map(([id, ad, , git]) => ({ ad: m(ad), es: ad, alt: m("İşlem"), once: true, git, erteli: id === "makineler" })),
      // m("Tüm projeler")de her proje için ayrı satır.
      ...(secili ? [secili] : projelerListe).map((p) => ({
        ad: m("Proje ayarları"), alt: m("İşlem · {proje}", { proje: p.ad }), es: `Proje ayarları ${p.yol}`, once: true, git: () => ayarAc(p.yol),
      })),
    ], this.girdi.value());
    // Aynı adlı iki sonuç projesiyle ayrılır.
    const adet = new Map();
    for (const { ad } of liste) adet.set(ad, (adet.get(ad) ?? 0) + 1);
    for (const s of liste) if (s.proje && adet.get(s.ad) > 1) s.alt += ` · ${s.proje}`;
    // Sorgu yokken seni bekleyenler üstte.
    return this.girdi.value().trim() ? liste : liste.sort((a, b) => Number(Boolean(b.bekliyor)) - Number(Boolean(a.bekliyor)));
  }

  git(sonuc, cx) {
    if (!sonuc) return;
    try {
      if (sonuc.erteli) return sonuc.git(cx, () => araKapat(this.p.overlay));
      if (sonuc.once) araKapat(this.p.overlay);
      sonuc.git();
      if (!sonuc.once) araKapat(this.p.overlay);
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
    const kutu = camPencere(v_flex().id("ara").track_focus(this.odak).h(450).min_h(0).p(8).rounded(kose("panel"))
      .border_1().border_color(t.border).bg(t.popover).text_color(t.foreground)
      .text_size(14).line_height("20px")
      .on_key_down((e, cx) => this.tus(e, cx))
      .child(camAlan(h_flex().flex_none().h(44).px(12).mb(8).items_center().rounded(hap(44)).border_1().border_color(t.border).bg(t.popover), hap(44))
        .child(Input.new(this.girdi).w_full().text_size(16)))
      .child(v_flex().id("ara-sonuclar").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.kaydir)
        .children(sonuclar.map((s, i) => camSatir(Button.new(`ara-${i}`).h(40).flex().flex_none().items_center().gap(12).px(8)
          .rounded(kose("satir")).bg(i === this.secili ? t.selected : t.popover), i === this.secili)
          .hover((el) => el.bg(t.hover)).cursor_pointer()
          .on_click((_e, cx) => this.git(s, cx))
          .child(div().flex_1().min_w_0().truncate().child(s.ad))
          .child(div().max_w(240).truncate().text_size(13).text_color(t.muted).child(s.alt))))
        .when(!sonuclar.length, (el) => el.child(div().px(4).py(8).text_size(13).text_color(t.muted)
          .child(durum === "yukleniyor" ? m("Panolar okunuyor…") : m("Sonuç yok. Daha kısa bir kelime dene.")))))
      .when(Boolean(this.hata || hatalar.length), (el) => el.child(div().px(4).text_color(t.blocked)
        .child(this.hata ?? hatalar[0].mesaj))));
    // Pencere dikeyde ortalandığı için boyu %76: kutu üstten %12'de durur.
    return v_flex().size_full().child(kutu)
      .child(div().flex_1().on_mouse_down("left", () => araKapat(this.p.overlay)));
  }
}
