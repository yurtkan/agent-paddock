import { div } from "gpui-kit";
import { Button, h_flex, v_flex } from "gpui-base";
import { checking, notify, panes, run, setAgentOrder } from "herdr";
import { programAraci } from "../cekirdek/ozet.js";
import { kotaBasligi, kotaIcerigi, kotaNotu } from "../ortak/kota-gorunum.js";
import { kotaIzle } from "../ortak/kota-veri.js";
import { ajanAdi, aracKaresi, baslik, durumNoktasi, mesaj } from "../ortak/parcalar.js";
import { etkinEkran, listeDurumu, projeAdi, projeAjanlari, seciliProje, yerelAjanlar, yerelSpaceler } from "../ortak/proje.js";
import { DURUM_AD, OLCU, renk } from "../ortak/tema.js";

const SIRA = { blocked: 0, done: 1, working: 2, idle: 3 };

function terminaleGit(ajan) {
  try {
    run("agent.focus", { terminal: ajan.address });
    // Alt ajan bir önizlemede açılır. Gerçek bir bölmesi varsa klavyeyi bölmeye ver.
    if (panes().some((p) => p.terminal === ajan.address)) run("pane.focus", { terminal: ajan.address });
  } catch (hata) {
    notify({ title: "Terminal açılamadı", body: String(hata?.message ?? hata), level: "error" });
  }
}

function ajanSatiri(ajan, proje) {
  const t = renk();
  const ad = ajanAdi(ajan);
  const durum = DURUM_AD[ajan.status] ?? "Açık";
  return Button.new(`yan-ajan-${ajan.address}`).w_full().flex_none().p(8).rounded(OLCU.kose)
    .border_1().border_color("#00000000")
    .when(ajan.focused, (el) => el.bg(t.selected))
    .hover((s) => s.bg(t.hover)).focus((s) => s.border_color(t.accent)).cursor_pointer()
    .selected(ajan.focused)
    .accessibility_label(`${ad}, ${ajan.program.name}, ${proje}, ${durum}`)
    .on_click(() => terminaleGit(ajan))
    .child(v_flex().w_full().min_w_0()
      .child(h_flex().items_center().gap(8).child(aracKaresi(programAraci(ajan.program)))
        .child(div().truncate().text_size(14).line_height("20px").font_medium().text_color(t.foreground).child(ad)))
      .child(h_flex().items_center().justify_between().gap(8)
        .child(kotaNotu(proje).min_w_0().truncate())
        .child(durumNoktasi(ajan.status, { yazili: true }))));
}

export default class Yan {
  init(cx) { kotaIzle(cx, "terminal"); }

  ajanlar() {
    const liste = v_flex().gap(4);
    const durum = listeDurumu();
    const proje = seciliProje();
    const ajanlar = durum === "ready"
      ? (proje ? projeAjanlari(proje) : yerelAjanlar()).sort((a, b) => SIRA[a.status] - SIRA[b.status])
      : [];
    if (!checking() && etkinEkran() === "terminal") setAgentOrder(ajanlar.map((a) => a.address));
    if (durum === "loading") return liste.child(kotaNotu("Ajanlar yükleniyor…"));
    if (durum === "unavailable") {
      return liste.child(mesaj("Ajan listesi alınamadı", "Herdr bağlantısını kontrol et.", { hata: true }));
    }
    if (!ajanlar.length) {
      return liste.child(mesaj(proje ? "Bu projede açık ajan yok" : "Açık ajan yok", "Bir ajan başlatınca burada görünür."));
    }

    const adlar = new Map(yerelSpaceler().map((s) => [s.id, s.folder ? projeAdi(s.folder) : s.name]));
    return liste.children(ajanlar.map((ajan) => ajanSatiri(ajan, proje?.ad ?? adlar.get(ajan.space) ?? ajan.space_name)));
  }

  render() {
    const t = renk();
    const simdi = Date.now();
    return v_flex().id("yan-panel").size_full().min_h(0).border_l_1().border_color(t.border)
      .bg("#101b1d").overflow_y_scrollbar().px(16).py(20)
      .child(v_flex().flex_none().gap(8)
        .child(kotaBasligi("terminal", "Kullanım"))
        .child(kotaIcerigi(simdi, true)))
      .child(v_flex().flex_none().gap(12).mt(24).pt(20).border_t_1().border_color(t.border)
        .child(baslik("Açık ajanlar")).child(v_flex().mx(-8).child(this.ajanlar())));
  }
}
