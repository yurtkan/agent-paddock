// Ekranların ortak küçük parçaları.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, Button } from "gpui-base";
import { agents, terminals } from "herdr";
import { programAraci } from "../cekirdek/ozet.js";
import { renk, ARAC_AD, DURUM_AD, OLCU } from "./tema.js";

export const ikon = (ad, boyut = 16) => svg(`mods/kokpit/ekranlar/ikon/${ad}.svg`).size(boyut).flex_none();

// window_drag bloğundaki denetimler basışı durdurmalı, yoksa pencere sürüklenir.
export const suruklemesiz = (el) => el.on_mouse_down("left", (_e, cx) => cx.stop_propagation());

export function dugme(id, metin, tikla, { birincil = false, kapali = false } = {}) {
  const t = renk();
  return suruklemesiz(Button.new(id))
    .flex().items_center().justify_center().gap(8).h(OLCU.dugme).px(12).rounded(OLCU.kose).flex_none()
    .border_1().border_color(birincil ? "#00000000" : t.border)
    .bg(birincil ? t.accent : t.selected)
    .text_color(birincil ? t.accent_foreground : t.foreground)
    .text_size(14).line_height("20px").font_medium()
    .when(!kapali, (el) => el.cursor_pointer()
      .hover((s) => (birincil ? s.bg(t.accentUstu) : s.border_color(t.muted)))
      .focus((s) => s.border_color(t.foreground))
      .on_click((_e, cx) => tikla(cx)))
    .when(kapali, (el) => el.disabled(true).opacity(0.45))
    .child(metin);
}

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
    .hover((s) => s.bg(t.cipUstu)).focus((s) => s.border_color(t.accent))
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
    .hover((s) => s.text_color(t.foreground)).focus((s) => s.border_color(t.accent))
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
export function anahtar(id, secenekler, secili, sec) {
  const t = renk();
  return h_flex().id(id).gap(4).p(4).rounded(OLCU.kose).bg(t.surface)
    .children(secenekler.map(([deger, ad]) =>
      suruklemesiz(Button.new(`${id}-${deger}`))
        .flex().flex_1().items_center().justify_center().h(28).px(12).rounded(4).cursor_pointer()
        .text_size(13).line_height("20px").text_color(deger === secili ? t.foreground : t.muted)
        .when(deger === secili, (el) => el.bg(t.selected))
        .border_1().border_color("#00000000")
        .hover((s) => s.text_color(t.foreground)).focus((s) => s.border_color(t.accent))
        .on_click((_e, cx) => sec(deger, cx))
        .child(ad)));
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
