// Terminal ekranının sekme şeridi. Yerleşik "tabs" modu Windows ve Linux'ta ikinci bir
// takım pencere düğmesi çizdiği ve bu kapatılamadığı için kullanılmıyor.
import { div } from "gpui-kit";
import { h_flex, Button, ScrollHandle } from "gpui-base";
import { panes, run } from "herdr";
import { renk, OLCU } from "../ortak/tema.js";
import { ikon, durumNoktasi } from "../ortak/parcalar.js";
import { projeAdi, anahtarYol, seciliProje, yerelSpaceler, ajanMenusuAc } from "../ortak/proje.js";
import { kapatIste } from "../ortak/kapat.js";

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

  sekme(s) {
    const t = renk();
    const ic = panes().find((p) => p.tab === s.id && p.program?.agent) ?? panes().find((p) => p.tab === s.id);
    const ad = s.named ? s.name : (ic?.program?.name ?? s.name);
    return h_flex().flex_none().items_center().h(32).pr(2).rounded(OLCU.kose)
      .border_1().border_color(s.active ? t.border : "#00000000")
      .when(s.active, (el) => el.bg(t.raised))
      .child(Button.new(`sekme-${s.id}`)
        .flex().items_center().gap(8).h(28).px(8).rounded(OLCU.kose).cursor_pointer()
        .border_1().border_color("#00000000").text_size(13)
        .text_color(s.active ? t.foreground : t.muted)
        .hover((h) => h.text_color(t.foreground)).focus((h) => h.border_color(t.accent))
        // Çift tık: Herdr yeni adı sorar.
        .on_click((e) => (e.click_count === 2 ? run("tab.rename", { id: s.id }) : run("tab.select", { id: s.id })))
        .when(Boolean(s.status), (el) => el.child(durumNoktasi(s.status)))
        .child(div().max_w(176).truncate().child(ad)))
      .child(this.dugme(`sekme-kapat-${s.id}`, `${ad} sekmesini kapat`, () => kapatIste({ sekme: s.id }))
        .size(24).text_size(12).child("✕"));
  }

  render() {
    const t = renk();
    const ogeler = [];
    let etkin = -1;
    const gruplar = this.gruplar();
    for (const g of gruplar) {
      if (g.ad) ogeler.push(div().flex_none().max_w(128).truncate().pl(8).pr(4).text_size(12).text_color(t.muted).child(g.ad));
      for (const s of g.sekmeler) {
        if (s.active) etkin = ogeler.length;
        ogeler.push(this.sekme(s));
      }
    }
    // Başka sekmeye geçilince ya da etkin sekmenin sırası değişince kaydır.
    const yer = `${gruplar.flatMap((g) => g.sekmeler).find((s) => s.active)?.id}:${etkin}`;
    if (etkin >= 0 && yer !== this.yer) {
      this.yer = yer;
      this.kaydir.scroll_to_item(etkin);
    }
    return h_flex().size_full().min_w_0().items_center().gap(4)
      .child(h_flex().id("sekme-serit").flex_1().min_w_0().h_full().items_center().gap(4)
        .overflow_x_scrollbar().track_scroll(this.kaydir)
        .children(ogeler))
      .child(this.dugme("sekme-yeni", "Yeni sekme", () => ajanMenusuAc())
        .child(ikon("plus").text_color(t.muted)));
  }
}
