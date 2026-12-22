// "+" ve "Ajan başlat" menüsü (openOverlay popup). Yerleşik "new-menu" yalnızca etkin
// space'te açtığı için bizim. Seçim yapılmadan hiçbir şey açılmaz.
import { div, svg, image } from "gpui-kit";
import { v_flex, Button } from "gpui-base";
import { knownAgents, spaces, run, props, closeOverlay, notify, checking } from "herdr";
import { renk, OLCU } from "../ortak/tema.js";
import { ikon, dugme } from "../ortak/parcalar.js";
import { seciliProje, projeAdi, projeMenuAc } from "../ortak/proje.js";

// Seçili proje; "Tüm projeler"de etkin space. null: açılacak yer yok.
function hedef() {
  const yerel = spaces().filter((s) => !s.machine);
  const secili = seciliProje();
  if (secili) {
    const uyan = yerel.filter((s) => secili.spaceler.includes(s.id));
    return { ad: secili.ad, yol: secili.yol, space: (uyan.find((s) => s.active) ?? uyan[0])?.id };
  }
  const etkin = yerel.find((s) => s.active);
  return etkin ? { ad: etkin.folder ? projeAdi(etkin.folder) : etkin.name, yol: etkin.folder, space: etkin.id } : null;
}

export default class BaslatMenu {
  init(cx) {
    this.ajanlar = null;
    // Tutamaçlar render içinde üretilemez.
    this.odak = new Map([["terminal", cx.focus_handle()]]);
    if (checking()) return;
    cx.spawn(async (cx) => {
      try {
        const ajanlar = (await knownAgents()).filter((a) => a.installed);
        for (const a of ajanlar) this.odak.set(a.key, cx.focus_handle());
        this.ajanlar = ajanlar;
      } catch {
        this.hata = true;
      }
      cx.notify();
    });
    cx.spawn(async (cx) => {
      await cx.sleep(0);
      this.odak.get("terminal")?.focus();
    });
  }

  baslat(argv) {
    const h = hedef();
    closeOverlay(props().overlay);
    if (!h) return;
    const ek = argv ? { argv } : {};
    try {
      if (h.space) run("tab.new", { space: h.space, ...ek });
      else run("space.new", { folder: h.yol, machine: "", ...ek });
    } catch (e) {
      notify({ title: "Terminal açılamadı", body: `${h.yol}: ${e?.message ?? e} Klasörün durduğunu denetle.`, level: "error" });
    }
  }

  tus(e, cx) {
    if (e.key !== "up" && e.key !== "down") return;
    const sira = [...this.odak.values()];
    const i = sira.findIndex((h) => h.is_focused());
    cx.stop_propagation();
    sira[(i + (e.key === "down" ? 1 : sira.length - 1)) % sira.length]?.focus();
  }

  satir(anahtar, simge, ad, argv) {
    const t = renk();
    return Button.new(`baslat-${anahtar}`).track_focus(this.odak.get(anahtar))
      .flex().flex_none().items_center().justify_start().gap(12).h(32).px(12).rounded(OLCU.kose).cursor_pointer()
      .border_1().border_color("#00000000").text_color(t.foreground)
      .hover((s) => s.bg(t.selected)).focus((s) => s.border_color(t.accent))
      .on_click(() => this.baslat(argv))
      .child(simge)
      .child(div().flex_1().truncate().child(ad));
  }

  render() {
    const t = renk();
    const h = hedef();
    const govde = v_flex().id("baslat-menu").size_full().p(8).gap(4).bg(t.popover).text_size(14)
      .on_key_down((e, cx) => this.tus(e, cx));
    const not = (metin) => div().px(12).py(4).text_size(13).text_color(t.muted).child(metin);
    if (!h) return govde
      .child(not("Açılacak proje yok. Önce bir proje seç."))
      .child(dugme("baslat-sec", "Proje seç", () => {
        closeOverlay(props().overlay);
        projeMenuAc();
      }, { birincil: true }));
    return govde
      .child(div().px(12).py(4).truncate().text_size(13).text_color(t.muted).child(`Proje: ${h.ad}`))
      .child(v_flex().id("baslat-liste").flex_1().min_h(0).overflow_y_scrollbar()
        .child(this.satir("terminal", ikon("term", 14).text_color(t.foreground), "Terminal"))
        .children((this.ajanlar ?? []).map((a) => this.satir(a.key,
          a.tint ? svg(a.icon).size(14).flex_none().text_color(t.foreground) : image(a.icon).w(14).h(14).flex_none(), a.name, a.run)))
        .when(this.hata, (el) => el.child(not("Ajanlar denetlenemedi. Menüyü yeniden aç.")))
        .when(!this.hata && !this.ajanlar, (el) => el.child(not("Kurulu ajanlar denetleniyor…")))
        .when(this.ajanlar?.length === 0, (el) => el.child(not("Kurulu ajan bulunamadı."))));
  }
}
