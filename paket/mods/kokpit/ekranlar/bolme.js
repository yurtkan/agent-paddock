// Bölme başlığı (düzenin pane.header'ı; Herdr props'a pane ve terminal ekler).
// Yerleşik "pane" modunun kapatması İngilizce onay istediği için bizim.
import { div, svg, image } from "gpui-kit";
import { h_flex, Button } from "gpui-base";
import { panes, run, home } from "herdr";
import { renk } from "../ortak/tema.js";
import { ikon, durumNoktasi } from "../ortak/parcalar.js";
import { kapatIste } from "../ortak/kapat.js";

function kisaKlasor(cwd) {
  if (!cwd) return "";
  const ev = home();
  return cwd === ev ? "~" : cwd.startsWith(`${ev}/`) || cwd.startsWith(`${ev}\\`) ? `~${cwd.slice(ev.length)}` : cwd;
}

export default class Bolme {
  constructor(view, props) { this.pane = props.pane; }

  dugme(simge, ad, tikla) {
    const t = renk();
    return Button.new(`bolme-${simge}-${this.pane}`).accessibility_label(ad)
      .flex().flex_none().items_center().justify_center().size(24).rounded(4).cursor_pointer()
      .border_1().border_color("#00000000")
      .hover((s) => s.bg(t.hover)).focus((s) => s.border_color(t.accent))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        tikla();
      })
      .child(ikon(simge, 14).text_color(t.muted));
  }

  render() {
    const t = renk();
    const p = panes().find((x) => x.pane === this.pane);
    if (!p) return div();
    const pane = p.pane;
    const ad = p.name || ((p.program?.agent || p.program?.shell) && p.program.name) || p.title || p.program?.name || "Terminal";
    const resim = !p.program?.icon ? null
      : p.program.tint ? svg(p.program.icon).size(14).flex_none().text_color(t.muted) : image(p.program.icon).w(14).h(14).flex_none();
    return h_flex().id(`bolme-${pane}`).size_full().px(8).gap(8).items_center()
      .bg(t.zemin).border_b(1).border_color(t.border).text_size(12)
      .on_click(() => run("pane.focus", { pane }))
      .when(Boolean(resim), (el) => el.child(resim))
      .child(div().flex_none().truncate().max_w(240).font_medium().text_color(t.foreground).child(ad))
      .child(div().flex_1().min_w_0().truncate().text_color(t.muted).child(kisaKlasor(p.cwd)))
      .when(Boolean(p.status), (el) => el.child(durumNoktasi(p.status, { yazili: true })))
      .child(this.dugme("split-right", "Sağa böl", () => run("pane.split", { direction: "right", pane })))
      .child(this.dugme("split-down", "Aşağı böl", () => run("pane.split", { direction: "down", pane })))
      .child(this.dugme(p.zoomed ? "unzoom" : "zoom", p.zoomed ? "Küçült" : "Büyüt", () => run("pane.zoom", { pane })))
      .child(this.dugme("close", "Bölmeyi kapat", () => kapatIste({ sekme: p.tab, pane })));
  }
}
