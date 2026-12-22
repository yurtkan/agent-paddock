// Terminalin boş görünümü ve etkin ajanın soru şeridi.
import { m } from "../cekirdek/dil.js";
import { div } from "gpui-kit";
import { h_flex, v_flex, Input, InputState } from "gpui-base";
import { checking, focused, notify, panes, run, settings, window } from "herdr";
import { terminalSorusu } from "../cekirdek/terminal-soru.js";
import { renk } from "../ortak/tema.js";
import { dugme, mesaj, iskelet, camAcik, camAlan, camKart, kose } from "../ortak/parcalar.js";
import {
  etkinEkran, yiginda, projeler, seciliProje, yerelSpaceler, listeDurumu, projeAc, yeniKimlik, projeMenuAc, yeniProjeAc, ajanMenusuAc,
} from "../ortak/proje.js";
import { PanoErisim } from "../ortak/pano.js";
import { soruYanitla } from "../ortak/yanit.js";
import { uzakTerminalOku } from "./nobet.js";

const SERIT = "terminal-soru";
const gorunur = () => window()?.visible !== false && etkinEkran() === "terminal";

class TerminalSoru {
  init() {
    this.erisim = new PanoErisim(() => {
      const space = yerelSpaceler().find((s) => s.active);
      const secili = seciliProje();
      if (!space || (secili && !secili.spaceler.includes(space.id))) return [];
      const proje = secili ?? projeler().find((p) => p.spaceler.includes(space.id));
      return proje ? [proje.yol] : [];
    }, gorunur);
    this.yanit = InputState.new({ placeholder: m("Başka bir yanıt yaz") });
    this.yanit.on("submit", (_e, cx) => this.gonder(cx, this.kayit, this.yanit.value()));
    this.mesgul = new Set();
  }

  close() { this.erisim.kapat(); }

  soru() {
    const tab = yerelSpaceler().find((s) => s.active)?.tabs.find((ta) => ta.active);
    if (!tab || yiginda("terminal-govde") !== "main") return null;
    const { bolme, kayit } = terminalSorusu({
      bolmeler: panes(), sekme: tab.id, odak: focused(), sonBolme: this.sonBolme,
      gorevler: this.erisim.oku().gorevler,
    });
    this.sonBolme = bolme;
    return kayit;
  }

  kimlik(kayit) {
    if (!kayit) return null;
    const { yol, gorev } = kayit;
    return JSON.stringify([yol, gorev.no, gorev.soru.zaman, gorev.soru.metin, gorev.soru.ajan ?? gorev.yazanAjan]);
  }

  yukseklik(boy) {
    if (boy === this.boy || checking() || !gorunur()) return;
    run("layout.resize", { id: SERIT, px: boy });
    this.boy = boy;
  }

  gonder(cx, kayit, metin) {
    metin = metin.trim();
    const id = this.kimlik(kayit);
    if (!metin || !id || this.taslak !== id || !gorunur() || id !== this.kimlik(this.soru()) || this.mesgul.has(id)) return;
    const { yol, gorev } = kayit;
    const beklenen = gorev.soru.ajan ?? gorev.yazanAjan;
    this.mesgul.add(id);
    this.hata = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await soruYanitla(cx, this.erisim, yol, gorev, metin, beklenen);
        if (this.kimlik(this.kayit) === id) this.yanit.set_value("");
      } catch (e) {
        this.hata = { id, metin: String(e?.message ?? e) };
      } finally {
        this.mesgul.delete(id);
        cx.notify();
      }
    });
  }

  render(cx) {
    this.erisim.esitle(cx);
    const kayit = this.soru();
    const id = this.kimlik(kayit);
    const onceki = this.kimlik(this.kayit);
    if (id !== onceki || this.taslak === undefined) {
      this.kayit = kayit;
      cx.spawn(async (cx) => {
        await cx.sleep(0);
        if (id !== this.kimlik(this.kayit)) return;
        this.yanit.set_value("");
        this.taslak = id;
        cx.notify();
      });
    }
    if (!kayit && this.boy !== 1 && !checking() && gorunur()) {
      cx.spawn(async (cx) => {
        await cx.sleep(0);
        if (!this.kayit) this.yukseklik(1);
      });
    }
    if (!kayit || this.taslak !== id) return div().size_full().bg(renk().terminal);
    const t = renk();
    const { soru } = kayit.gorev;
    const kapali = this.mesgul.has(id);
    return camKart(v_flex().id(SERIT).size_full().min_h(0).bg(t.blockbg).overflow_y_scrollbar(), { uyari: true })
      .child(v_flex().flex_none().gap(12).px(20).py(16).when(!camAcik(), (el) => el.border_t_1().border_color(t.blockCizgi))
        .on_size_change(({ height }, cx) => {
          const boy = Math.min(200, Math.ceil(height / settings().zoom));
          cx.spawn(async (cx) => {
            await cx.sleep(0);
            if (id === this.kimlik(this.kayit)) this.yukseklik(boy);
          });
        })
        .child(div().text_size(14).font_semibold().text_color(t.foreground).child(soru.metin))
        .child(h_flex().flex_wrap().gap(8)
          .children(soru.secenekler.map((s, i) => dugme(`terminal-yanit-${i}`, div().min_w_0().child(s),
            (cx) => this.gonder(cx, kayit, s), { birincil: i === 0, kapali })
            .h_auto().min_h(36).max_w_full().py(8).accessibility_label(s)))
          .child(h_flex().flex_1().flex_basis(180).min_w(180).items_center().gap(8)
            .child(camAlan(h_flex().flex_1().min_w_0().h(36).px(12).items_center().rounded(kose("alan"))
              .border_1().border_color(t.border).bg(t.raised))
              .child(Input.new(this.yanit).flex_1().min_w_0().accessibility_label(m("Ajan için yanıt"))))
            .child(dugme("terminal-yanit-gonder", m("Gönder"), (cx) => this.gonder(cx, kayit, this.yanit.value()), { kapali }))))
        .when(this.hata?.id === id, (el) => el.child(div().text_size(13).text_color(t.blocked).child(this.hata.metin))));
  }
}

export default class TerminalBos {
  constructor(_view, props) {
    this.serit = props.soru ? new TerminalSoru() : null;
  }

  init() { this.serit?.init(); }
  close() { this.serit?.close(); }

  terminalAc(cx, yol) {
    if (this.aciyor) return;
    this.aciyor = true;
    cx.spawn(async (cx) => {
      try {
        await projeAc(cx, yol, yeniKimlik());
      } catch (e) {
        notify({ title: m("Terminal açılamadı"), body: m("{yol}: {hata} Klasörün durduğunu denetle.", { yol, hata: e?.message ?? e }), level: "error" });
      }
      this.aciyor = false;
      cx.notify();
    });
  }

  icerik() {
    const secili = seciliProje();
    const uzak = uzakTerminalOku(secili);
    if (uzak?.durum === "loading") return mesaj(m("Uzak makineye bağlanılıyor"), m("{makine} hazır olunca terminali burada görünür.", { makine: uzak.makine }));
    if (uzak?.durum === "unavailable") {
      return mesaj(m("Uzak makineye ulaşılamıyor"), m("{makine} bağlantısını Makineler menüsünden kontrol et.", { makine: uzak.makine }), { hata: true });
    }
    if (uzak && !uzak.alan) return mesaj(m("Bu makinede açık alan yok"), m("{makine} üzerinde bir terminal aç.", { makine: uzak.makine }));
    const durum = listeDurumu();
    if (durum === "loading") return iskelet();
    if (durum === "unavailable") return mesaj(m("Açık terminaller okunamadı"), m("herdr-core'a ulaşılamıyor. Herdr'ı yeniden başlat."), { hata: true });
    // Projenin space'i var ama henüz etkin değil: geçiş sürüyor.
    if (secili?.spaceler.length) return iskelet();
    if (secili) return mesaj(m("Bu projede açık terminal yok"), m("{ad} klasöründe bir terminal aç ya da ajan başlat.", { ad: secili.ad }), {
      eylem: h_flex().gap(8)
        .child(dugme("bos-terminal", m("Terminal aç"), (cx) => this.terminalAc(cx, secili.yol), { birincil: true }))
        .child(dugme("bos-ajan", m("Ajan başlat"), () => ajanMenusuAc())),
    });
    if (yerelSpaceler().length) return mesaj(m("Uzak terminal gösterilmiyor"), m("Bu bilgisayardaki bir terminal için Açık ajanlar'dan ya da proje menüsünden seç."));
    const var_ = projeler().length > 0;
    return mesaj(m("Açık terminal yok"), var_ ? m("Terminal açmak için bir proje seç.") : m("Başlamak için bir proje ekle."), {
      eylem: var_
        ? dugme("bos-sec", m("Proje seç"), () => projeMenuAc(), { birincil: true })
        : dugme("bos-yeni", m("Yeni proje ekle"), () => yeniProjeAc(), { birincil: true }),
    });
  }

  render(cx) {
    return this.serit ? this.serit.render(cx) : div().size_full().p(20).bg(renk().terminal).child(this.icerik());
  }
}
