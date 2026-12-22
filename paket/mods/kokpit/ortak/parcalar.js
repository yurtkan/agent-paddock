// Ekranların ortak küçük parçaları.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, Button, Popover, ScrollHandle } from "gpui-base";
import { agents, settings, shared, terminals } from "herdr";
import { programAraci } from "../cekirdek/ozet.js";
import { listede, vurguTasi } from "../cekirdek/secim.js";
import { renk, ARAC_AD, DURUM_AD, OLCU } from "./tema.js";

export const ikon = (ad, boyut = 16) => svg(`mods/kokpit/ekranlar/ikon/${ad}.svg`).size(boyut).flex_none();

// window_drag bloğundaki denetimler basışı durdurmalı, yoksa pencere sürüklenir.
export const suruklemesiz = (el) => el.on_mouse_down("left", (_e, cx) => cx.stop_propagation());

export function dugme(id, metin, tikla, { birincil = false, kapali = false } = {}) {
  const t = renk();
  return suruklemesiz(Button.new(id))
    .flex().items_center().justify_center().gap(8).h(OLCU.dugme).px(12).rounded(OLCU.kose).flex_none()
    .border_1().border_color(birincil ? "#00000000" : t.border)
    .bg(birincil ? t.birincil : t.selected)
    .text_color(birincil ? t.birincilYazi : t.foreground)
    .text_size(14).line_height("20px").font_medium()
    .when(!kapali, (el) => el.cursor_pointer()
      .hover((s) => (birincil ? s.bg(t.accentUstu) : s.border_color(t.muted)))
      .focus((s) => s.border_color(t.foreground))
      .on_click((_e, cx) => tikla(cx)))
    .when(kapali, (el) => el.disabled(true).opacity(0.45))
    .child(metin);
}

// Panoda sorusu bekleyen ajan, bildirdiği durum ne olursa olsun "seni bekliyor"dur. Listeyi "ust" yayınlar.
export const ajanDurumu = (adres, durum) => (shared("kokpit.soranlar")?.includes(adres) ? "blocked" : durum);

// Boşta: içi boş halka. metin verilirse adın yerine o yazılır ("2 çalışıyor").
export function durumNoktasi(durum, { yazili = false, metin = null } = {}) {
  const t = renk();
  const c = t[durum] ?? t.muted;
  const nokta = div().size(8).flex_none().rounded(4);
  return h_flex().items_center().gap(8).flex_none()
    .child(durum === "idle" ? nokta.border_1().border_color(c) : nokta.bg(c))
    .when(yazili || metin !== null, (el) => el.child(div().text_size(13).text_color(c)
      .when(durum === "blocked", (el) => el.font_medium())
      .child(metin ?? DURUM_AD[durum] ?? "Açık")));
}

export const aracKaresi = (arac) => {
  const t = renk();
  return div().size(8).flex_none().rounded(2).bg(t[arac] ?? t.muted);
};

export const baslik = (metin) => div().text_size(15).line_height("20px").font_semibold().text_color(renk().foreground).child(metin);

// "Claude Sonnet". Sürümlü model adları (gpt-6.2-sol) olduğu gibi kalır.
export const modelAdi = (model) => (model === "varsayılan" ? ""
  : /^[a-zçğıöşü]+$/.test(model) ? model[0].toLocaleUpperCase("tr") + model.slice(1) : model);
export const aracAdi = (a) => (a ? [ARAC_AD[a.arac], modelAdi(a.model)].filter(Boolean).join(" ") : "Seçilmedi");

/** Ajanın ekranda görünen adı: verilen ad (hc --name), yoksa başlık, en son araç adı.
 *  ajan: agents()/yerelTumAjanlar() kaydı ya da terminal adresi. */
export function ajanAdi(ajan, terminaller) {
  const adres = typeof ajan === "string" ? ajan : ajan?.address;
  // Çok ad yazan ekran adres → terminal dizinini verir.
  const terminal = terminaller instanceof Map ? terminaller.get(adres) : terminals().find((t) => t.address === adres);
  const a = typeof ajan === "string" ? agents().find((x) => x.address === adres) : ajan;
  const program = a?.program ?? terminal?.program;
  return terminal?.name || a?.pane_name || a?.title || terminal?.title
    || ARAC_AD[programAraci(program)] || program?.name || adres || "Ajan";
}

// Ajan çipi: araç karesi, ad, sağda durum noktası. Seni bekleyen turuncu zeminlidir.
// bas: basışta çağrılır (sürükleme başlatmak için).
export function ajanCipi(id, { arac, ad, durum, etiket, ipucu, bas = null }) {
  const t = renk();
  const bekliyor = durum === "blocked";
  const nokta = div().size(8).flex_none().rounded(4);
  return Button.new(id)
    .on_mouse_down("left", (e, cx) => {
      cx.stop_propagation();
      bas?.(e, cx);
    })
    .flex().items_center().gap(8).min_w_0().h(28).px(8).rounded(4).cursor_pointer()
    .border_1().border_color("#00000000").text_size(13).line_height("20px").text_color(t.foreground)
    .bg(bekliyor ? t.blockbg : t.selected)
    .hover((s) => s.bg(t.cipUstu)).focus((s) => s.border_color(t.odak))
    .accessibility_label(etiket ?? `${ARAC_AD[arac] ?? "Ajan"}, ${ad}, ${DURUM_AD[durum] ?? "Açık"}${ipucu ? `, ${ipucu}` : ""}`)
    .when(Boolean(ipucu), (el) => el.tooltip(ipucu))
    .child(aracKaresi(arac))
    .child(div().flex_1().min_w_0().truncate().child(ad))
    .child(durum === "idle" || !t[durum] ? nokta.bg(t.idle) : nokta.bg(t[durum]));
}

// Metin bağlantısı: altı çizili, sessiz.
export function baglanti(id, metin, tikla) {
  const t = renk();
  return suruklemesiz(Button.new(id)).flex().flex_none().cursor_pointer().rounded(4).underline()
    .border_1().border_color("#00000000").text_size(13).line_height("20px").text_color(t.muted)
    .hover((s) => s.text_color(t.foreground)).focus((s) => s.border_color(t.odak))
    .on_click((_e, cx) => tikla(cx)).child(metin);
}

// Boş ve hata halleri: ne olduğu ve ne yapılacağı.
export function mesaj(ust, alt, { hata = false, eylem = null } = {}) {
  const t = renk();
  return v_flex().gap(4).p(16).rounded(12).border_1().border_dashed().border_color(t.muted)
    .line_height("20px")
    .child(div().font_medium().text_color(hata ? t.blocked : t.foreground).child(ust))
    .child(div().text_color(t.muted).child(alt))
    .when(Boolean(eylem), (el) => el.child(h_flex().pt(8).child(eylem)));
}

export function iskelet() {
  const t = renk();
  return v_flex().gap(12).py(4).children([240, 192, 136].map((w, i) =>
    div().h(16).w(w).rounded(4).bg(t.raised)
      .id(`iskelet-${i}`)
      .loop("opacity", { from: 1, to: 0.45, period: 1400 })));
}

// secenekler: [[deger, ad]]
export function anahtar(id, secenekler, secili, sec, { sola = false } = {}) {
  const t = renk();
  return h_flex().id(id).gap(4).p(4).rounded(OLCU.kose).bg(t.surface)
    .children(secenekler.map(([deger, ad]) =>
      suruklemesiz(Button.new(`${id}-${deger}`))
        .flex().flex_1().items_center().when(sola, (el) => el.justify_start()).when(!sola, (el) => el.justify_center()).h(28).px(12).rounded(4).cursor_pointer()
        .text_size(13).line_height("20px").text_color(deger === secili ? t.foreground : t.muted)
        .when(deger === secili, (el) => el.bg(t.selected))
        .border_1().border_color("#00000000")
        .hover((s) => s.text_color(t.foreground)).focus((s) => s.border_color(t.odak))
        .on_click((_e, cx) => sec(deger, cx))
        .child(ad)));
}

const SATIR = 32;
const LISTE_BOYU = 280;

/** Açılır seçim alanı: liste sayfayı itmez, üstünde açılır. Aynı anda biri açıktır.
 *  Görünüm init()'te bir tane kurar, render'da ciz() ile çizer. */
export class Secici {
  constructor(cx) {
    this.acik = null;
    this.vurgu = null;
    this.guncel = [];
    this.yukari = false;
    // Tetiğin son ölçülen alt kenarı; klavyeyle açılışta da kullanılır.
    this.alt = new Map();
    this.eni = new Map();
    this.odak = cx.focus_handle();
    this.kaydir = ScrollHandle.new();
  }

  kapat() { this.acik = null; }

  ac(id, secenekler, secili, cx) {
    // Altında yer yoksa yukarı açılır; tetik hiç ölçülmediyse aşağı.
    const boy = Math.min(LISTE_BOYU, secenekler.length * SATIR + 10) + 4;
    const pencere = globalThis.window.viewport_size().height / (settings().zoom ?? 1);
    this.yukari = this.alt.has(id) && pencere - this.alt.get(id) < boy;
    this.acik = id;
    this.guncel = secenekler;
    this.vurgu = listede(secenekler, secili) ? secili : secenekler[0]?.[0];
    this.kaydir.scroll_to_item(Math.max(0, secenekler.findIndex(([deger]) => deger === this.vurgu)));
    cx.notify();
  }

  // Seçilen değer güncel listede yoksa yalnızca kapanır.
  sec(deger, sec, cx) {
    this.kapat();
    if (listede(this.guncel, deger)) sec(deger, cx);
    cx.notify();
  }

  tus(e, cx, sec) {
    if (e.key === "escape") this.kapat();
    else if (e.key === "enter") this.sec(this.vurgu, sec, cx);
    else {
      const yeni = vurguTasi(this.guncel, this.vurgu, e.key);
      if (yeni === undefined) return;
      this.vurgu = yeni;
      this.kaydir.scroll_to_item(this.guncel.findIndex(([deger]) => deger === yeni));
    }
    cx.stop_propagation();
    cx.notify();
  }

  ciz(id, ad, secenekler, secili, sec, { kapali = false, bos = "Seç" } = {}) {
    const t = renk();
    const metin = secenekler.find(([deger]) => deger === secili)?.[1] ?? bos;
    const tetik = Button.new(id).accessibility_label(`${ad}: ${metin}`)
      .flex().items_center().gap(8).w_full().h(36).px(12).rounded(OLCU.kose).border_1().border_color(t.border)
      .bg(t.raised).text_size(14).text_color(t.foreground)
      .when(!kapali, (el) => el.cursor_pointer().hover((s) => s.border_color(t.muted)).focus((s) => s.border_color(t.odak)))
      .when(kapali, (el) => el.disabled(true).opacity(0.45))
      .child(div().flex_1().min_w_0().truncate().child(metin))
      .child(ikon("down").text_color(t.muted));
    const kutu = v_flex().w_full().min_w_0()
      .on_size_change(({ width }) => this.eni.set(id, Math.round(width / (settings().zoom ?? 1))));
    if (kapali) return kutu.child(tetik);
    const acik = this.acik === id;
    if (acik) this.guncel = secenekler;
    const liste = v_flex().id(`${id}-liste`).track_focus(this.odak).w(this.eni.get(id) ?? 240).max_h(LISTE_BOYU)
      .overflow_y_scroll().track_scroll(this.kaydir).p(4).rounded(OLCU.kose).border_1().border_color(t.border).bg(t.popover)
      .text_size(14).line_height("20px").text_color(t.foreground)
      .on_key_down((e, cx) => this.tus(e, cx, sec))
      .children(secenekler.map(([deger, adi], i) => Button.new(`${id}-${i}`)
        .flex().flex_none().items_center().justify_start().w_full().h(SATIR).px(8).rounded(4).cursor_pointer()
        .accessibility_label(deger === secili ? `${adi}, seçili` : adi)
        .border_1().border_color(deger === this.vurgu ? t.odak : "#00000000")
        .when(deger === secili, (el) => el.bg(t.selected))
        .hover((s) => s.bg(t.selected))
        .on_click((_e, cx) => this.sec(deger, sec, cx))
        .child(div().min_w_0().truncate().child(adi))));
    return kutu
      .on_mouse_down("left", (e) => { if (e.bounds) this.alt.set(id, (e.bounds.y + e.bounds.height) / (settings().zoom ?? 1)); })
      .on_key_down((e, cx) => {
        if (this.acik === id || !["enter", "space", "down"].includes(e.key)) return;
        cx.stop_propagation();
        this.ac(id, secenekler, secili, cx);
      })
      .child(Popover.new(`${id}-acilir`).anchor(this.yukari ? "bottom_left" : "top_left")
        .open(acik).track_focus(this.odak)
        .on_open_change((acilsin, cx) => {
          if (acilsin) return this.ac(id, secenekler, secili, cx);
          if (this.acik === id) this.kapat();
          cx.notify();
        })
        .trigger(tetik)
        .content(div().when(this.yukari, (el) => el.pb(4)).when(!this.yukari, (el) => el.pt(4)).child(liste)));
  }
}

// Henüz yazılmamış ekranların boş hali.
export const bosEkran = (ust, alt) => div().size_full().p(OLCU.bosluk).child(mesaj(ust, alt));

export function talimatKutusu(talimat, dosya, onayla, vazgec) {
  const t = renk();
  return v_flex().gap(8).p(8).rounded(4).border_1().border_color(t.border)
    .child(baslik("Proje talimatını onayla"))
    .child(div().text_size(13).text_color(t.muted).child(dosya))
    .child(v_flex().id("proje-talimat").max_h(160).overflow_y_scrollbar()
      .child(div().text_size(13).child(talimat)))
    .child(h_flex().gap(4).flex_wrap()
      .child(dugme("talimat-onayla", "Onayla ve başlat", onayla, { birincil: true }))
      .child(dugme("talimat-vazgec", "Vazgeç", vazgec)));
}
