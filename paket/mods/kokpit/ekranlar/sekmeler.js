// Terminal ekranının sekme şeridi. Yerleşik "tabs" modu Windows ve Linux'ta ikinci bir
// takım pencere düğmesi çizdiği ve bu kapatılamadığı için kullanılmıyor.
import { div } from "gpui-kit";
import { h_flex, Button, ScrollHandle } from "gpui-base";
import { panes, run } from "herdr";
import { renk, OLCU } from "../ortak/tema.js";
import { ajanAdi, aracKaresi, ikon } from "../ortak/parcalar.js";
import { projeAdi, anahtarYol, seciliProje, yerelSpaceler, ajanMenusuAc } from "../ortak/proje.js";
import { kapatIste } from "../ortak/kapat.js";
import { bolmeDugmeleri } from "./bolme.js";
import { programAraci } from "../cekirdek/ozet.js";

export default class Sekmeler {
  init() { this.kaydir = ScrollHandle.new(); }

  dugme(id, ad, tikla) {
    const t = renk();
    return Button.new(id).accessibility_label(ad)
      .flex().flex_none().items_center().justify_center().size(28).rounded(OLCU.kose).cursor_pointer()
      .border_1().border_color("#00000000").text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).focus((s) => s.border_color(t.accent))
      .on_click(tikla);
  }

  // Seçili projenin sekmeleri; "Tüm projeler"de bütün yerel space'ler proje adına göre gruplu.
  gruplar() {
    const secili = seciliProje();
    const gruplar = new Map();
    for (const space of yerelSpaceler()) {
      if (secili && !secili.spaceler.includes(space.id)) continue;
      const k = space.folder ? anahtarYol(space.folder) : space.id;
      if (!gruplar.has(k)) gruplar.set(k, { ad: secili ? null : space.folder ? projeAdi(space.folder) : space.name, sekmeler: [] });
      // Yalnızca gösterilen space'in etkin sekmesi seçili görünür.
      gruplar.get(k).sekmeler.push(...space.tabs.map((s) => ({ ...s, active: space.active && s.active })));
    }
    return [...gruplar.values()];
  }

  sekme(s, ic) {
    const t = renk();
    const ad = ic?.program?.agent
      ? ajanAdi({ address: ic.terminal, pane_name: ic.name, title: ic.title, program: ic.program })
      : s.named ? s.name : ic?.name || ic?.program?.name || s.name;
    const kapatGorunur = s.active || this.ustundeki === s.id;
    return h_flex().id(`sekme-satir-${s.id}`).flex_none().items_center().h(36).pr(4).rounded(OLCU.kose)
      .when(s.active, (el) => el.bg(t.selected)).hover((h) => h.bg(s.active ? t.selected : t.hover))
      .on_hover((ustunde, cx) => {
        const id = ustunde ? s.id : this.ustundeki === s.id ? null : this.ustundeki;
        if (id === this.ustundeki) return;
        this.ustundeki = id;
        cx.notify();
      })
      .child(Button.new(`sekme-${s.id}`)
        .flex().flex_none().items_center().gap(8).h(36).pl(12).pr(4).rounded(OLCU.kose).cursor_pointer()
        .border_1().border_color("#00000000").text_size(14)
        .text_color(s.active ? t.foreground : t.muted)
        .when(s.active, (el) => el.font_medium()).selected(s.active)
        .hover((h) => h.text_color(t.foreground)).focus((h) => h.border_color(t.accent))
        // Çift tık: Herdr yeni adı sorar.
        .on_click((e) => (e.click_count === 2 ? run("tab.rename", { id: s.id }) : run("tab.select", { id: s.id })))
        .child(aracKaresi(programAraci(ic?.program)))
        .child(div().max_w(176).truncate().child(ad)))
      .child(this.dugme(`sekme-kapat-${s.id}`, `${ad} sekmesini kapat`, () => kapatIste({ sekme: s.id }))
        .size(22).text_size(12)
        .when(!kapatGorunur, (el) => el.text_color("#00000000"))
        .focus((h) => h.text_color(t.foreground).border_color(t.accent))
        .child("✕"));
  }

  render() {
    const t = renk();
    const bolmeler = panes();
    const ogeler = [];
    let etkinBolme = null;
    let etkin = -1;
    let etkinSekme = null;
    const gruplar = this.gruplar();
    for (const g of gruplar) {
      if (g.ad && gruplar.length > 1) ogeler.push(div().flex_none().max_w(128).truncate().pl(8).pr(4).text_size(12).text_color(t.muted).child(g.ad));
      for (const s of g.sekmeler) {
        const liste = bolmeler.filter((p) => p.tab === s.id);
        if (s.active) {
          etkin = ogeler.length;
          etkinSekme = s.id;
          if (s.panes === 1 || s.zoomed) etkinBolme = liste.find((p) => p.zoomed) ?? liste[0];
        }
        ogeler.push(this.sekme(s, liste.find((p) => p.program?.agent) ?? liste[0]));
      }
    }
    const yer = `${etkinSekme}:${etkin}`;
    if (yer !== this.yer) {
      this.yer = yer;
      this.etkin = etkin;
      if (etkin >= 0) this.kaydir.scroll_to_item(etkin);
    }

    const denetimler = h_flex().flex_none().items_center().gap(4).pl(8)
      .when(Boolean(etkinBolme), (el) => el.children(bolmeDugmeleri(etkinBolme)))
      .child(this.dugme("sekme-yeni", "Yeni sekme", () => ajanMenusuAc())
        .child(ikon("plus").text_color(t.muted)));
    return h_flex().size_full().min_w_0().items_center().px(12)
      .bg("#0a1416").border_b_1().border_color(t.border)
      .child(div().w(0).flex_grow_1().min_w_0().h_full().overflow_hidden()
        .child(h_flex().id("sekme-serit").size_full().items_center().gap(4)
          .overflow_x_scrollbar().track_scroll(this.kaydir)
          .on_size_change((_boyut, cx) => {
            if (this.etkin < 0) return;
            this.kaydir.scroll_to_item(this.etkin);
            cx.notify();
          })
          .children(ogeler)))
      .child(denetimler);
  }
}
