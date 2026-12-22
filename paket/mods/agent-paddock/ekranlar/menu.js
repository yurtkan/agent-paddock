import { m } from "../cekirdek/dil.js";
import { exists } from "fs/promises";
import { div } from "gpui-kit";
import { v_flex, Button } from "gpui-base";
import { appHome, checking, notify, setShared, settings, shared, window } from "herdr";
import { renk, OLCU, TEMA, TEMA_GORSEL_HATA } from "../ortak/tema.js";
import { camAcik, camSatir, camYuzey, hap, ikon, kose, suruklemesiz } from "../ortak/parcalar.js";
import { EKRANLAR, etkinEkran, ekranaGit, listeDurumu, projeler, seciliProje, temaUygula, temaSec, temaSecimi, darMi, TEMA_ISTEK } from "../ortak/proje.js";
import { etkinMakine, makineAdi, makineSimgesi, MAKINE_DUGME_BOYU, MENU_ALT, MENU_ALT_PAYI } from "../ortak/ayarlar.js";
import { secimGecerli } from "../cekirdek/temalar.js";
import { PanoErisim } from "../ortak/pano.js";
import { bekleyenler } from "../ortak/bildirimler.js";

export default class Menu {
  constructor(view) { this.view = view; }
  init(cx) {
    this.odak = EKRANLAR.map(() => cx.focus_handle());
    // Rozet pano sorularını da sayar.
    this.erisim = new PanoErisim(() => listeDurumu() === "loading" ? null : projeler().map((p) => p.yol),
      () => window()?.visible !== false);
    this.odakAlt = MENU_ALT.map(() => cx.focus_handle());
    if (checking()) return;
    // Tema dosyaya buradan yazılır. Açılışta: kurulum düzeni yenilediyse seçili tema geri uygulanır.
    this.temaIstek = shared(TEMA_ISTEK);
    const temaYaz = (cx) => cx.spawn(async () => {
      await this.gorselDenetle();
      await temaUygula();
    });
    cx.timer.after(0, (cx) => { if (secimGecerli(shared(TEMA))) temaYaz(cx); });
    cx.timer.every(250, (cx) => {
      if (shared(TEMA_ISTEK) === this.temaIstek) return;
      this.temaIstek = shared(TEMA_ISTEK);
      temaYaz(cx);
    });
    cx.timer.after(0, (cx) => this.erisim.esitle(cx));
    cx.timer.every(500, (cx) => this.erisim.esitle(cx));
  }

  // Seçili görsel silinmişse Manzara'ya döner ve söyler.
  async gorselDenetle() {
    const { zemin, gorsel } = temaSecimi();
    if (zemin !== "gorsel" || !gorsel || await exists(`${appHome()}/${gorsel}`)) return;
    const soz = m("Seçili görsel bulunamadı, Manzara'ya dönüldü.");
    setShared(TEMA_GORSEL_HATA, soz);
    notify({ title: m("Arka plan değişti"), body: soz, level: "warning" });
    temaSec({ zemin: "manzara" });
  }

  close() { this.erisim.kapat(); }

  odaklan() { this.odak[Math.max(0, EKRANLAR.findIndex(([k]) => k === etkinEkran()))].focus(); }

  tus(e, cx) {
    const n = EKRANLAR.length;
    let i = this.odak.findIndex((h) => h.is_focused());
    if (i < 0) i = EKRANLAR.findIndex(([k]) => k === etkinEkran());
    if (e.key === "down") i = (i + 1) % n;
    else if (e.key === "up") i = (i + n - 1) % n;
    else if (e.key === "home") i = 0;
    else if (e.key === "end") i = n - 1;
    else return;
    cx.stop_propagation();
    this.odak[i].focus();
    ekranaGit(EKRANLAR[i][0]);
    cx.notify();
  }

  // Alt grup kendi içinde gezilir.
  altTus(e, cx) {
    const n = MENU_ALT.length;
    let i = Math.max(0, this.odakAlt.findIndex((h) => h.is_focused()));
    if (e.key === "down") i = (i + 1) % n;
    else if (e.key === "up") i = (i + n - 1) % n;
    else if (e.key === "home") i = 0;
    else if (e.key === "end") i = n - 1;
    else return;
    cx.stop_propagation();
    this.odakAlt[i].focus();
    cx.notify();
  }

  altGrup(sigar) {
    const t = renk();
    const dar = darMi();
    const makine = etkinMakine();
    const satirlar = MENU_ALT.map(([kimlik, ad, simge, ac], i) => {
      const makineDugmesi = kimlik === "makineler";
      const yazi = makineDugmesi ? makineAdi(makine) : m(ad);
      return camSatir(suruklemesiz(Button.new(`menu-${kimlik}`))
        .track_focus(this.odakAlt[i])
        .tab_index(EKRANLAR.length + i + 1)
        .accessibility_label(makineDugmesi ? m("Makineler, {ad}", { ad: yazi }) : m(ad))
        .when(dar, (el) => el.tooltip(yazi).justify_center())
        .flex().flex_none().items_center().gap(8).h(MAKINE_DUGME_BOYU).px(dar ? 0 : 8).rounded(kose("satir")).cursor_pointer()
        .border_1().border_color(makineDugmesi ? t.border : "#00000000")
        .when(makineDugmesi, (el) => el.bg(t.surface))
        .text_size(13).text_color(t.muted)
        .hover((s) => s.text_color(t.foreground).bg(t.hover))
        .focus((s) => s.border_color(t.odak))
        .on_click((_e, cx) => ac(cx))
        .child(ikon(makineDugmesi ? makineSimgesi(makine) : simge, 16).text_color(t.muted))
        .when(!dar, (el) => el.child(div().flex_1().min_w_0().truncate().child(yazi)))
        .when(!dar && makineDugmesi, (el) => el.child(ikon("up", 14))));
    });
    return v_flex().id("menu-alt").min_h(MAKINE_DUGME_BOYU).gap(4)
      .on_key_down((e, cx) => this.altTus(e, cx))
      .child(v_flex().id("menu-alt-kaydir").gap(4).min_h(0)
        .when(!sigar, (el) => el.flex_shrink(1).overflow_y_scrollbar())
        .child(div().flex_none().h(1).mb(4).bg(t.border))
        .children(satirlar.slice(0, -1)))
      .child(satirlar.at(-1));
  }

  render() {
    const t = renk();
    const etkin = etkinEkran();
    const bekleyen = bekleyenler(this.erisim.oku().gorevler, projeler(), seciliProje()).length;
    // macOS pencere düğmeleri panelin üstüne biner (26..40); öğeler 16 px sonra başlar.
    const ust = window()?.platform === "macos" ? 56 : 20;
    const dar = darMi();
    // Üst boşluk dışında: beş ekran, ayraçlı alt grup ve aralar 421 px tutar.
    const sigar = globalThis.window.viewport_size().height / (settings().zoom ?? 1) >= ust + 421;
    const cam = camAcik();
    // Panel kenardan içeride, sağda bloğun sonuna dayanır. İç dolgu 8 (dar menüde 4).
    const pay = OLCU.kenar;
    const ic = dar ? 4 : 8;
    return v_flex().id("menu").size_full().pt(ust).pl(pay + ic).pr(ic).pb(MENU_ALT_PAYI).gap(4).text_size(14).line_height("20px")
      .on_key_down((e, cx) => this.tus(e, cx))
      // İlk çocuk: satırların arkasında kalır, yerleşime katılmaz.
      .when(cam, (el) => el.child(camYuzey(div().absolute().top(pay).bottom(pay).left(pay).right(0))))
      .children(EKRANLAR.map(([kimlik, ad, simge], i) =>
        camSatir(suruklemesiz(Button.new(`menu-${kimlik}`))
          .track_focus(this.odak[i])
          .tab_index(i + 1)
          .accessibility_label(kimlik === "genel" && bekleyen ? m("{ad}, {n} bekleyen", { ad: m(ad), n: bekleyen }) : m(ad))
          .flex().items_center().gap(12).flex_none().h(40).px(dar ? 0 : 8).rounded(kose("satir")).relative().when(dar, (el) => el.tooltip(m(ad)).justify_center()).cursor_pointer()
          .border_1().border_color("#00000000")
          .text_color(kimlik === etkin ? t.foreground : t.muted)
          .when(kimlik === etkin, (el) => el.bg(t.camSecili).font_medium())
          .hover((s) => s.text_color(t.foreground).bg(kimlik === etkin ? t.camSecili : t.hover))
          .focus((s) => s.border_color(t.odak))
          .on_click(() => ekranaGit(kimlik))
          .child(ikon(simge, 18).text_color(kimlik === etkin ? t.foreground : t.muted))
          .when(!dar, (el) => el.child(div().flex_1().child(m(ad))))
          .when(kimlik === "genel" && bekleyen > 0, (el) => el.child(
            div().when(dar, (b) => b.absolute().top(0).right(0)).min_w(20).h(20).px(4).flex().items_center().justify_center().rounded(hap(20))
              .bg(t.blocked).text_color(t.rozet).text_size(12).font_semibold().child(String(bekleyen)))), kimlik === etkin)))
      // Yer varken grup dibe yaslı durur; yalnız alçak pencerede kayar.
      .child(div().flex_1().min_h(8))
      .child(this.altGrup(sigar));
  }
}
