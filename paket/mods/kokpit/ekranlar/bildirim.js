import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { closeOverlay, notify, setShared, shared } from "herdr";
import { baslik, dugme } from "../ortak/parcalar.js";
import { renk } from "../ortak/tema.js";
import { PanoErisim } from "../ortak/pano.js";
import { soruYanitla } from "../ortak/yanit.js";
import { ajanaGit, goreveGit } from "../ortak/git.js";

export const BILDIRIM_KAPALI = "kokpit.bildirimKapali";
export const BILDIRIM_GONDERIM = "kokpit.bildirimGonderim";
export const BILDIRIM_OLCU = "kokpit.bildirimOlcu";

export default class Bildirim {
  constructor(_view, props) {
    this.p = props;
    this.hata = props.hata;
  }

  kapat() { closeOverlay(this.p.overlay); }
  close() {
    this.kapandi = true;
    setShared(BILDIRIM_KAPALI, this.p.ornek);
  }

  ac(cx) {
    const { yol, gorev, adres } = this.p;
    try {
      if (gorev) goreveGit(yol, gorev.no);
      else ajanaGit(yol, adres);
      this.kapat();
    } catch (e) {
      this.hata = e.message;
      cx.notify();
    }
  }

  yanitla(cx, metin) {
    if (this.mesgul) return;
    this.mesgul = true;
    this.hata = null;
    const { yol, gorev, adres, ornek } = this.p;
    setShared(BILDIRIM_GONDERIM, ornek);
    cx.spawn(async (cx) => {
      try {
        await soruYanitla(cx, new PanoErisim(() => [], () => false), yol, gorev, metin, adres);
        if (!this.kapandi) this.kapat();
      } catch (e) {
        this.hata = String(e?.message ?? e);
        if (this.kapandi) notify({ title: "Yanıt işlemi tamamlanamadı", body: this.hata, level: "error" });
      } finally {
        this.mesgul = false;
        if (shared(BILDIRIM_GONDERIM) === ornek) setShared(BILDIRIM_GONDERIM, null);
      }
    }, { owner: null });
  }

  render() {
    const t = renk();
    const { gorev, ajan, proje, adres, width, azamiBoy, zoom, icerikBoyu, ornek } = this.p;
    const olculuyor = icerikBoyu === null;
    const kapali = this.mesgul || olculuyor;
    const metin = (icerik) => div().w_full().min_w_0().whitespace_normal().child(icerik);
    return v_flex().id("bildirim").w(width).max_h(azamiBoy).rounded(8).p(12).gap(8)
      .border_1().border_color(t.border).bg(t.popover).text_color(t.foreground)
      .when(olculuyor, (el) => el.opacity(0))
      .on_size_change(({ height }) => {
        const boy = Math.ceil(height / zoom);
        if (boy !== icerikBoyu && boy > 0) setShared(BILDIRIM_OLCU, { ornek, boy, hata: this.hata });
      })
      .child(baslik(`${ajan} · ${proje}`))
      .when(Boolean(adres && adres !== ajan), (el) => el.child(div().text_size(13).text_color(t.muted).child(adres)))
      .when(Boolean(gorev), (el) => el.child(v_flex().id("bildirim-soru").min_h(0).overflow_y_scrollbar().gap(8)
        .child(metin(gorev.soru.metin).flex_none())
        .child(h_flex().gap(4).flex_wrap().w_full().children(gorev.soru.secenekler.map((s, i) =>
          dugme(`bildirim-yanit-${i}`, div().min_w_0().whitespace_normal().child(s), (cx) => this.yanitla(cx, s), { kapali })
            .h_auto().min_h(28).max_w_full().py(4).accessibility_label(s))))))
      .when(!gorev, (el) => el.child(metin("Ajan seni bekliyor.")))
      .when(Boolean(this.hata), (el) => el.child(metin(this.hata).text_size(13).text_color(t.blocked)))
      .child(h_flex().flex_none().items_center().gap(8)
        .child(dugme("bildirim-ac", gorev ? "Aç" : "Terminali aç", (cx) => this.ac(cx), { birincil: true, kapali }).h(32))
        .child(dugme("bildirim-kapat", "Kapat", () => this.kapat(), { kapali })
          .h(24).px(8).text_size(12).bg(t.popover).text_color(t.muted)));
  }
}
