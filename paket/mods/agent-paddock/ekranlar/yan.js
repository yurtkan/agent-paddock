import { m } from "../cekirdek/dil.js";
import { div } from "gpui-kit";
import { Button, h_flex, v_flex } from "gpui-base";
import { agents, checking, notify, panes, run, setAgentOrder } from "herdr";
import { programAraci } from "../cekirdek/ozet.js";
import { kotaBasligi, kotaIcerigi, kotaNotu } from "../ortak/kota-gorunum.js";
import { kotaIzle } from "../ortak/kota-veri.js";
import { ajanAdi, ajanDurumu, aracKaresi, baslik, durumNoktasi, mesaj, camAcik, camKart, camSatir, kose } from "../ortak/parcalar.js";
import { etkinEkran, listeDurumu, projeAdi, projeAjanlari, seciliProje, yerelAjanlar, yerelSpaceler } from "../ortak/proje.js";
import { DURUM_AD, OLCU, renk } from "../ortak/tema.js";
import { uzakAjanlariSec, uzakTerminalOku } from "./nobet.js";

const SIRA = { blocked: 0, done: 1, working: 2, idle: 3 };

function terminaleGit(ajan) {
  try {
    run("agent.focus", { terminal: ajan.address });
    // Alt ajan bir önizlemede açılır. Gerçek bir bölmesi varsa klavyeyi bölmeye ver.
    if (panes().some((p) => p.terminal === ajan.address)) run("pane.focus", { terminal: ajan.address });
  } catch (hata) {
    notify({ title: m("Terminal açılamadı"), body: String(hata?.message ?? hata), level: "error" });
  }
}

function ajanSatiri(ajan, proje, hal) {
  const t = renk();
  const ad = ajanAdi(ajan);
  const durum = m(DURUM_AD[hal] ?? m("Açık"));
  const satir = Button.new(`yan-ajan-${ajan.address}`).w_full().flex().flex_none().items_center().h(56).px(8).rounded(kose("satir"))
    .border_1().border_color("#00000000")
    .when(ajan.focused, (el) => el.bg(t.selected))
    .hover((s) => s.bg(t.hover)).focus((s) => s.border_color(t.odak)).cursor_pointer()
    .selected(ajan.focused)
    .accessibility_label(`${ad}, ${ajan.program.name}, ${proje}, ${durum}`)
    .on_click(() => terminaleGit(ajan))
    .child(v_flex().w_full().min_w_0().line_height("20px")
      .child(h_flex().items_center().gap(8).child(aracKaresi(programAraci(ajan.program)))
        .child(div().truncate().text_size(14).line_height("20px").font_medium().text_color(t.foreground).child(ad)))
      .child(h_flex().items_center().justify_between().gap(8)
        .child(kotaNotu(proje).min_w_0().truncate())
        .child(durumNoktasi(hal, { yazili: true }))));
  return camSatir(satir, ajan.focused);
}

export default class Yan {
  init(cx) { kotaIzle(cx, "terminal"); }

  ajanlar() {
    const liste = v_flex().gap(4);
    const proje = seciliProje();
    const uzak = uzakTerminalOku(proje);
    const durum = uzak?.durum ?? listeDurumu();
    const hal = (ajan) => uzak ? ajan.status : ajanDurumu(ajan.address, ajan.status);
    let ajanlar = [];
    if (durum === "ready") {
      if (uzak) ajanlar = uzakAjanlariSec(uzak, agents());
      else ajanlar = proje ? projeAjanlari(proje) : yerelAjanlar();
    }
    ajanlar.sort((a, b) => SIRA[hal(a)] - SIRA[hal(b)]);
    if (!checking() && etkinEkran() === "terminal") setAgentOrder(ajanlar.map((a) => a.address));
    if (durum === "loading") return liste.child(kotaNotu(uzak ? m("Uzak makineye bağlanılıyor…") : m("Ajanlar yükleniyor…")));
    if (durum === "unavailable") {
      return liste.child(uzak
        ? mesaj(m("Uzak makineye ulaşılamıyor"), m("{makine} bağlantısını Makineler menüsünden kontrol et.", { makine: uzak.makine }), { hata: true, tur: "icKart" })
        : mesaj(m("Ajan listesi alınamadı"), m("Herdr bağlantısını kontrol et."), { hata: true, tur: "icKart" }));
    }
    if (!ajanlar.length) {
      const baslik = uzak ? m("Bu makinede açık ajan yok") : proje ? m("Bu projede açık ajan yok") : m("Açık ajan yok");
      return liste.child(mesaj(baslik, m("Bir ajan başlatınca burada görünür."), { tur: "icKart" }));
    }

    const alanlar = uzak?.alanlar ?? yerelSpaceler();
    const adlar = new Map(alanlar.map((s) => [s.id, !uzak && s.folder ? projeAdi(s.folder) : s.name]));
    return liste.children(ajanlar.map((ajan) => ajanSatiri(ajan, proje?.ad ?? adlar.get(ajan.space) ?? ajan.space_name, hal(ajan))));
  }

  render() {
    const t = renk();
    const simdi = Date.now();
    const kullanim = v_flex().flex_none().gap(8)
      .child(kotaBasligi("terminal", m("Kullanım")))
      .child(kotaIcerigi(simdi, true));
    const cam = camAcik();
    // Cam kartın dolgusu 8: satırlar kenara oturur, başlık onların yazısıyla (8 px) hizalanır.
    const ajanlar = v_flex().flex_none().gap(12)
      .child(baslik(m("Açık ajanlar")).when(cam, (el) => el.px(8).pt(8)))
      .child(v_flex().when(!cam, (el) => el.mx(-8)).child(this.ajanlar()));
    const panel = v_flex().id("yan-panel").size_full().min_h(0).overflow_y_scrollbar();
    // Cam açıkken iki yüzen kart; ayraçların yerini kartlar arası boşluk alır.
    if (cam) {
      return panel.p(OLCU.kenar).gap(OLCU.kenar)
        .child(camKart(kullanim.p(16).border_1()))
        .child(camKart(ajanlar.p(8).border_1(), { tur: "panel" }));
    }
    return panel.border_l_1().border_color(t.border).bg(t.sayfa).px(16).py(16)
      .child(kullanim)
      .child(ajanlar.mt(24).pt(16).border_t_1().border_color(t.border));
  }
}
