// Ekranların ortak küçük parçaları.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, Button } from "gpui-base";
import { renk, DURUM_AD, OLCU } from "./tema.js";

export const ikon = (ad, boyut = 16) => svg(`mods/kokpit/ekranlar/ikon/${ad}.svg`).size(boyut).flex_none();

// window_drag bloğundaki denetimler basışı durdurmalı, yoksa pencere sürüklenir.
export const suruklemesiz = (el) => el.on_mouse_down("left", (_e, cx) => cx.stop_propagation());

export function dugme(id, metin, tikla, { birincil = false, kapali = false } = {}) {
  const t = renk();
  return suruklemesiz(Button.new(id))
    .flex().items_center().justify_center().gap(8).h(OLCU.dugme).px(12).rounded(OLCU.kose).flex_none()
    .border_1().border_color(birincil ? t.accent : t.border)
    .bg(birincil ? t.accent : t.selected)
    .text_color(birincil ? t.accent_foreground : t.foreground)
    .font_medium()
    .when(!kapali, (el) => el.cursor_pointer().hover((s) => s.border_color(t.muted)).focus((s) => s.border_color(t.foreground))
      .on_click((_e, cx) => tikla(cx)))
    .when(kapali, (el) => el.disabled(true).opacity(0.45))
    .child(metin);
}

export function durumNoktasi(durum, { yazili = false } = {}) {
  const t = renk();
  const c = t[durum] ?? t.muted;
  return h_flex().items_center().gap(8).flex_none()
    .child(div().size(8).flex_none().rounded(4).bg(c))
    .when(yazili, (el) => el.child(div().text_size(13).text_color(c).child(DURUM_AD[durum] ?? "Açık")));
}

export const aracKaresi = (arac) => {
  const t = renk();
  return div().size(8).flex_none().rounded(2).bg(t[arac] ?? t.muted);
};

export const baslik = (metin) => div().text_size(15).font_semibold().text_color(renk().foreground).child(metin);

// Boş ve hata halleri: ne olduğu ve ne yapılacağı.
export function mesaj(ust, alt, { hata = false, eylem = null } = {}) {
  const t = renk();
  return v_flex().gap(4).p(16).rounded(12).border_1().border_color(hata ? t.blocked : t.border)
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
        .text_size(13).text_color(deger === secili ? t.foreground : t.muted)
        .when(deger === secili, (el) => el.bg(t.selected))
        .border_1().border_color("#00000000")
        .hover((s) => s.text_color(t.foreground)).focus((s) => s.border_color(t.accent))
        .on_click((_e, cx) => sec(deger, cx))
        .child(ad)));
}

// Henüz yazılmamış ekranların boş hali.
export const bosEkran = (ust, alt) => div().size_full().p(OLCU.bosluk).child(mesaj(ust, alt));

export function kotaCubugu(yuzde, gecenYuzde, uyari) {
  const t = renk();
  const oran = (deger) => `${Math.min(100, Math.max(0, deger))}%`;
  return div().relative().h(4).flex_none().w_full().rounded(4).bg(t.track)
    .child(div().h_full().w(oran(yuzde)).rounded(4).bg(uyari ? t.blocked : t.accent))
    .when(Number.isFinite(gecenYuzde), (el) => el
      .child(div().absolute().bottom(4).left(oran(gecenYuzde)).w(2).h(4).bg(t.foreground)));
}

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
