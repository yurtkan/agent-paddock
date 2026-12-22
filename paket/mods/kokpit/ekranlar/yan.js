import { div } from "gpui-kit";
import { Button, h_flex, v_flex } from "gpui-base";
import { checking, notify, panes, run, setAgentOrder } from "herdr";
import { durumSuresi } from "../cekirdek/sure.js";
import { kotaBasligi, kotaIcerigi, kotaNotu } from "../ortak/kota-gorunum.js";
import { kotaIzle } from "../ortak/kota-veri.js";
import { baslik, durumNoktasi, mesaj } from "../ortak/parcalar.js";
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

function ajanSatiri(ajan, proje, simdi) {
  const t = renk();
  const ad = ajan.program.name;
  const baslik = ajan.pane_name || ajan.title;
  const sekme = ajan.tab_name || ajan.address;
  const ayrinti = baslik && baslik !== sekme && baslik !== ad ? `${sekme} · ${baslik}` : sekme;
  const durum = durumSuresi(DURUM_AD[ajan.status] ?? "Açık", ajan.since, simdi);
  const alt = proje ? `${proje} · ${durum}` : durum;
  return Button.new(`yan-ajan-${ajan.address}`).w_full().flex_none().p(8).rounded(OLCU.kose)
    .border_1().border_color(ajan.focused ? t.border : "#00000000")
    .when(ajan.focused, (el) => el.bg(t.selected))
    .hover((s) => s.bg(t.hover)).focus((s) => s.border_color(t.accent)).cursor_pointer()
    .accessibility_label(`${ad}, ${ayrinti}, ${alt}`)
    .on_click(() => terminaleGit(ajan))
    .child(v_flex().w_full().min_w_0().gap(4)
      .child(h_flex().items_center().gap(8).child(durumNoktasi(ajan.status))
        .child(div().truncate().font_medium().text_color(t.foreground).child(ad)))
      .child(kotaNotu(ayrinti).truncate())
      .child(kotaNotu(alt, ajan.status === "blocked")));
}

export default class Yan {
  init(cx) { kotaIzle(cx, "terminal"); }

  ajanlar(simdi) {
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
    return liste.children(ajanlar.map((ajan) => ajanSatiri(ajan, proje ? null : adlar.get(ajan.space) ?? ajan.space_name, simdi)));
  }

  render() {
    const t = renk();
    const simdi = Date.now();
    return v_flex().size_full().w(OLCU.yan).min_h(0).border_l_1().border_color(t.border)
      .child(v_flex().flex_none().max_h("66%").min_h(0).gap(4).p(8).border_b_1().border_color(t.border)
        .child(kotaBasligi("terminal", "Kullanım"))
        .child(v_flex().id("yan-kota").flex_shrink_1().min_h(0).overflow_y_scrollbar().child(kotaIcerigi(simdi, true))))
      .child(v_flex().id("yan-ajanlar").flex_1().min_h(0).overflow_y_scrollbar().gap(8).p(12)
        .child(baslik("Açık ajanlar")).child(this.ajanlar(simdi)));
  }
}
