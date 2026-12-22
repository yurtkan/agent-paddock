// Terminal ekranının sekme şeridi. Yerleşik "tabs" modu Windows ve Linux'ta ikinci bir
// takım pencere düğmesi çizdiği ve bu kapatılamadığı için kullanılmıyor.
import { m } from "../cekirdek/dil.js";
import { div } from "gpui-kit";
import { h_flex, Button, ScrollHandle } from "gpui-base";
import { panes, run } from "herdr";
import { renk } from "../ortak/tema.js";
import { ajanAdi, aracKaresi, ikon, camAcik, camKart, camSatir, hap, kose } from "../ortak/parcalar.js";
import { anahtarYol, seciliProje, yerelSpaceler, ajanMenusuAc } from "../ortak/proje.js";
import { kapatIste } from "../ortak/kapat.js";
import { bolmeDugmeleri } from "./bolme.js";
import { programAraci } from "../cekirdek/ozet.js";
import { uzakTerminalOku } from "./nobet.js";

export default class Sekmeler {
  init() { this.kaydir = ScrollHandle.new(); }

  dugme(id, ad, tikla) {
    const t = renk();
    return Button.new(id).accessibility_label(ad)
      .flex().flex_none().items_center().justify_center().size(28).rounded(hap(28)).cursor_pointer()
      .border_1().border_color("#00000000").text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).focus((s) => s.border_color(t.odak))
      .on_click(tikla);
  }

  // Uzakta yalnız etkin alan; yerelde seçili projenin veya etkin klasörün alanları.
  sekmeler(secili, uzak) {
    if (uzak) return uzak.alan?.tabs ?? [];
    const yerel = yerelSpaceler();
    const etkin = yerel.find((s) => s.active);
    const anahtar = (s) => (s.folder ? anahtarYol(s.folder) : s.id);
    return yerel.filter((s) => (secili ? secili.spaceler.includes(s.id) : etkin && anahtar(s) === anahtar(etkin)))
      // Yalnızca gösterilen space'in etkin sekmesi seçili görünür.
      .flatMap((space) => space.tabs.map((s) => ({ ...s, active: space.active && s.active })));
  }

  sekme(s, ic) {
    const t = renk();
    const ad = ic?.program?.agent
      ? ajanAdi({ address: ic.terminal, pane_name: ic.name, title: ic.title, program: ic.program })
      : s.named ? s.name : ic?.name || ic?.program?.name || s.name;
    const kapatGorunur = s.active || this.ustundeki === s.id;
    const satir = h_flex().id(`sekme-satir-${s.id}`).relative().flex_none().items_center().h(36).rounded(kose("dugme"))
      .when(s.active, (el) => el.bg(t.selected));
    // Etkin sekme tam haptır.
    return camSatir(satir, s.active, kose("dugme")).hover((h) => h.bg(s.active ? t.selected : t.hover))
      .on_hover((ustunde, cx) => {
        const id = ustunde ? s.id : this.ustundeki === s.id ? null : this.ustundeki;
        if (id === this.ustundeki) return;
        this.ustundeki = id;
        cx.notify();
      })
      .child(Button.new(`sekme-${s.id}`)
        .flex().flex_none().items_center().gap(8).h(36).pl(s.active ? 11 : kapatGorunur ? 6 : 11).pr(s.active ? 18 : kapatGorunur ? 16 : 11).rounded(kose("dugme")).cursor_pointer()
        .border_1().border_color("#00000000").text_size(14)
        .text_color(s.active ? t.foreground : t.muted)
        .when(s.active, (el) => el.font_medium()).selected(s.active)
        .hover((h) => h.text_color(t.foreground)).focus((h) => h.border_color(t.odak))
        // Çift tık: Herdr yeni adı sorar.
        .on_click((e) => (e.click_count === 2 ? run("tab.rename", { id: s.id }) : run("tab.select", { id: s.id })))
        .child(aracKaresi(programAraci(ic?.program)))
        .child(div().max_w(176).truncate().child(ad)))
      // Görünmezken fare hedefi de olmaz.
      .when(kapatGorunur, (el) => el.child(this.dugme(`sekme-kapat-${s.id}`, m("{ad} sekmesini kapat", { ad }), () => kapatIste({ sekme: s.id }))
        // Sağ iç boşlukta durur. Üzerine gelinen sekmede ad 5 px sola kayar; sekme genişlemez.
        .absolute().right(0).top(8).w(12).h(20).rounded(kose("cip")).text_size(10)
        .focus((h) => h.text_color(t.foreground).border_color(t.odak))
        .child("✕")));
  }

  render() {
    const t = renk();
    const bolmeler = panes();
    const secili = seciliProje();
    const uzak = uzakTerminalOku(secili);
    const ogeler = [];
    let etkinBolme = null;
    let etkin = -1;
    let etkinSekme = null;
    for (const s of this.sekmeler(secili, uzak)) {
      const liste = bolmeler.filter((p) => p.tab === s.id);
      if (s.active) {
        etkin = ogeler.length;
        etkinSekme = s.id;
        if (s.panes === 1 || s.zoomed) etkinBolme = liste.find((p) => p.zoomed) ?? liste[0];
      }
      ogeler.push(this.sekme(s, liste.find((p) => p.program?.agent) ?? liste[0]));
    }
    const yer = `${etkinSekme}:${etkin}`;
    if (yer !== this.yer) {
      this.yer = yer;
      this.etkin = etkin;
      if (etkin >= 0) this.kaydir.scroll_to_item(etkin);
    }

    const denetimler = h_flex().flex_none().items_center().gap(4).pl(8)
      .when(Boolean(etkinBolme), (el) => el.children(bolmeDugmeleri(etkinBolme)))
      .when(!uzak || Boolean(uzak.alan), (el) => el.child(
        this.dugme("sekme-yeni", uzak ? m("Uzak makinede terminal aç") : m("Yeni sekme"),
          () => uzak ? run("tab.new", { space: uzak.alan.id }) : ajanMenusuAc())
          .child(ikon("plus").text_color(t.muted))));
    const uzakBos = uzak?.durum === "loading" ? m("Uzak makineye bağlanılıyor…")
      : uzak?.durum === "unavailable" ? m("{makine} bağlantısı yok.", { makine: uzak.makine })
        : uzak && !ogeler.length ? m("Bu makinede açık terminal yok.") : null;
    const serit = h_flex().size_full().min_w_0().items_center().px(12)
      .bg(t.zemin).border_b_1().border_color(t.border);
    const dolu = camKart(serit, { tur: "panel" })
      .child(div().w(0).flex_grow_1().min_w_0().h_full().overflow_hidden()
        .child(h_flex().id("sekme-serit").size_full().items_center().gap(4)
          .overflow_x_scrollbar().track_scroll(this.kaydir)
          .on_size_change((_boyut, cx) => {
            if (this.etkin < 0) return;
            this.kaydir.scroll_to_item(this.etkin);
            cx.notify();
          })
          .children(ogeler)
          .when(Boolean(uzakBos), (el) => el.child(div().truncate().text_size(13).text_color(t.muted).child(uzakBos)))))
      .child(denetimler);
    // Cam açıkken şerit yüzen kapsüldür; terminalin kendisi dolu kalır.
    return camAcik() ? div().size_full().py(4).child(dolu) : dolu;
  }
}
